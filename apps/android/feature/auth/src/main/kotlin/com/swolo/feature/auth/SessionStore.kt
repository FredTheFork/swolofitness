package com.swolo.feature.auth

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

interface SessionStore {
    suspend fun load(): String?
    suspend fun save(value: String)
    suspend fun clear()
}

/**
 * Credentials are encrypted with a non-exportable Android Keystore key before
 * touching SharedPreferences. A restore on another device cannot decrypt them.
 */
class EncryptedSessionStore(context: Context) : SessionStore {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    override suspend fun load(): String? = withContext(Dispatchers.IO) {
        val encoded = prefs.getString(KEY_CIPHERTEXT, null) ?: return@withContext null
        runCatching {
            val (ivPart, dataPart) = encoded.split(':', limit = 2)
            val iv = Base64.decode(ivPart, Base64.NO_WRAP)
            val data = Base64.decode(dataPart, Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(data), Charsets.UTF_8)
        }.getOrElse {
            clearBlocking()
            null
        }
    }

    override suspend fun save(value: String) {
        withContext(Dispatchers.IO) {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey())
            val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
            prefs.edit()
                .putString(
                    KEY_CIPHERTEXT,
                    "${Base64.encodeToString(cipher.iv, Base64.NO_WRAP)}:" +
                        Base64.encodeToString(encrypted, Base64.NO_WRAP),
                )
                .commit()
        }
    }

    override suspend fun clear() = withContext(Dispatchers.IO) { clearBlocking() }

    private fun clearBlocking() {
        prefs.edit().remove(KEY_CIPHERTEXT).commit()
        runCatching {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) keyStore.deleteEntry(KEY_ALIAS)
        }
    }

    private fun secretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    private companion object {
        const val PREFS = "swolo.session"
        const val KEY_CIPHERTEXT = "credentials"
        const val KEY_ALIAS = "swolo.session.key"
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
