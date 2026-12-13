package my.gov.moh.hqs.notify;

import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.client.methods.HttpPost;
import org.bouncycastle.jce.ECNamedCurveTable;
import org.bouncycastle.jce.interfaces.ECPublicKey;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.junit.jupiter.api.Test;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Security;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Real Web Push encryption with the pinned Bouncy Castle (1.85, upgraded on 13 Dec 2026 for CVE-2025-14813 and
 * related advisories): a browser-style subscription key pair, a VAPID pair, aes128gcm encryption and the signed
 * request are produced without error. Nothing is sent.
 */
class PushEncryptionTest {

    @Test
    void encryptsAndSignsAPushMessage() throws Exception {
        Security.addProvider(new BouncyCastleProvider());
        KeyPair browser = ecKeyPair();
        KeyPair vapid = ecKeyPair();
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);

        String p256dh = Base64.getUrlEncoder().withoutPadding().encodeToString(((ECPublicKey) browser.getPublic()).getQ().getEncoded(false));
        String authB64 = Base64.getUrlEncoder().withoutPadding().encodeToString(auth);
        Notification n = new Notification("https://fcm.googleapis.com/fcm/send/test", p256dh, authB64,
                "{\"notification\":{\"title\":\"A0001\"}}".getBytes(), 60);

        PushService push = new PushService(vapid, "mailto:qms@hsi.moh.gov.my");
        HttpPost post = push.preparePost(n, Encoding.AES128GCM);

        assertThat(post.getFirstHeader("Content-Encoding").getValue()).isEqualTo("aes128gcm");
        assertThat(post.getFirstHeader("Authorization").getValue()).startsWith("vapid t=");
        assertThat(post.getEntity().getContentLength()).isGreaterThan(30);
    }

    private static KeyPair ecKeyPair() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("ECDH", BouncyCastleProvider.PROVIDER_NAME);
        g.initialize(ECNamedCurveTable.getParameterSpec("prime256v1"), new SecureRandom());
        return g.generateKeyPair();
    }
}
