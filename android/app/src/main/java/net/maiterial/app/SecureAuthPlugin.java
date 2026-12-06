package net.maiterial.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureAuth")
public class SecureAuthPlugin extends Plugin {

    private static final Object LOCK = new Object();
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "maiterial_net_auth_v2";
    private static final String LEGACY_KEY_ALIAS = "maiterial_net_auth_v1";
    private static final String PREFS_NAME = "maiterial_secure_auth_prefs";
    private static final String PREF_KEY_BLOB = "encrypted_session_blob";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_BITS = 128;
    private static final int MAX_PAYLOAD_BYTES = 64 * 1024;
    private static final byte[] AAD_BYTES =
        "net.maiterial.app:maiterial_net_auth_v2:encrypted_session_blob".getBytes(StandardCharsets.UTF_8);

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            KEYSTORE_PROVIDER
        );
        KeyGenParameterSpec.Builder specBuilder = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            specBuilder.setUnlockedDeviceRequired(true);
        }

        keyGenerator.init(specBuilder.build());
        return keyGenerator.generateKey();
    }

    private void deleteLegacyKeyQuietly() {
        try {
            KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
            keyStore.load(null);
            if (keyStore.containsAlias(LEGACY_KEY_ALIAS)) {
                keyStore.deleteEntry(LEGACY_KEY_ALIAS);
            }
        } catch (Exception ignored) {
            // ignore
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String payload = call.getString("payload");
        if (payload == null) {
            call.reject("Missing payload");
            return;
        }
        byte[] plaintextBytes = payload.getBytes(StandardCharsets.UTF_8);
        if (plaintextBytes.length > MAX_PAYLOAD_BYTES) {
            Arrays.fill(plaintextBytes, (byte) 0);
            call.reject("Session payload exceeds maximum allowed size.");
            return;
        }

        synchronized (LOCK) {
            byte[] combined = null;
            byte[] ciphertext = null;
            try {
                SecretKey key = getOrCreateSecretKey();
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, key);
                cipher.updateAAD(AAD_BYTES);
                byte[] iv = cipher.getIV();
                ciphertext = cipher.doFinal(plaintextBytes);

                combined = new byte[iv.length + ciphertext.length];
                System.arraycopy(iv, 0, combined, 0, iv.length);
                System.arraycopy(ciphertext, 0, combined, iv.length, ciphertext.length);

                String encoded = Base64.encodeToString(combined, Base64.NO_WRAP);
                SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit().putString(PREF_KEY_BLOB, encoded).commit();
                deleteLegacyKeyQuietly();

                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to encrypt session data.");
            } finally {
                Arrays.fill(plaintextBytes, (byte) 0);
                if (ciphertext != null) Arrays.fill(ciphertext, (byte) 0);
                if (combined != null) Arrays.fill(combined, (byte) 0);
            }
        }
    }

    @PluginMethod
    public void load(PluginCall call) {
        synchronized (LOCK) {
            byte[] combined = null;
            byte[] iv = null;
            byte[] ciphertext = null;
            byte[] plaintext = null;
            try {
                SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String encoded = prefs.getString(PREF_KEY_BLOB, null);
                if (encoded == null || encoded.isEmpty()) {
                    JSObject res = new JSObject();
                    res.put("payload", JSONObjectNull());
                    call.resolve(res);
                    return;
                }
                combined = Base64.decode(encoded, Base64.NO_WRAP);
                if (combined.length <= GCM_IV_LENGTH || combined.length > MAX_PAYLOAD_BYTES + 128) {
                    prefs.edit().remove(PREF_KEY_BLOB).commit();
                    JSObject res = new JSObject();
                    res.put("payload", JSONObjectNull());
                    call.resolve(res);
                    return;
                }
                iv = new byte[GCM_IV_LENGTH];
                ciphertext = new byte[combined.length - GCM_IV_LENGTH];
                System.arraycopy(combined, 0, iv, 0, GCM_IV_LENGTH);
                System.arraycopy(combined, GCM_IV_LENGTH, ciphertext, 0, ciphertext.length);

                SecretKey key = getOrCreateSecretKey();
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
                cipher.updateAAD(AAD_BYTES);
                plaintext = cipher.doFinal(ciphertext);

                JSObject res = new JSObject();
                res.put("payload", new String(plaintext, StandardCharsets.UTF_8));
                call.resolve(res);
            } catch (Exception e) {
                // Key invalidated, upgraded from v1, or corrupted blob — clear cleanly so user signs in fresh
                try {
                    SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().remove(PREF_KEY_BLOB).commit();
                    deleteLegacyKeyQuietly();
                } catch (Exception ignored) {
                    // ignore
                }
                JSObject res = new JSObject();
                res.put("payload", JSONObjectNull());
                call.resolve(res);
            } finally {
                if (combined != null) Arrays.fill(combined, (byte) 0);
                if (iv != null) Arrays.fill(iv, (byte) 0);
                if (ciphertext != null) Arrays.fill(ciphertext, (byte) 0);
                if (plaintext != null) Arrays.fill(plaintext, (byte) 0);
            }
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        synchronized (LOCK) {
            try {
                SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit().remove(PREF_KEY_BLOB).commit();
                deleteLegacyKeyQuietly();
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Failed to clear saved session.");
            }
        }
    }

    private Object JSONObjectNull() {
        return org.json.JSONObject.NULL;
    }
}
