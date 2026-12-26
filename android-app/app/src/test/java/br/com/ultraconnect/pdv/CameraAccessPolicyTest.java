package br.com.ultraconnect.pdv;

import org.junit.Test;
import static org.junit.Assert.*;

public class CameraAccessPolicyTest {
    private static final String VIDEO = "android.webkit.resource.VIDEO_CAPTURE";
    private static final String AUDIO = "android.webkit.resource.AUDIO_CAPTURE";
    private static final String HOME = "https://ultraconnectbrasa.com.br";
    private boolean allows(String origin, String page, String... resources) {
        return CameraAccessPolicy.allows(origin, page, resources, VIDEO);
    }
    @Test public void permitsOnlyTheCurrentTrustedOrigin() {
        assertTrue(allows(HOME, HOME + "/pdv", VIDEO));
        assertTrue(allows(HOME + ":443", HOME + "/", VIDEO));
        assertTrue(allows("https://ultrabrasa.lovable.app", "https://ultrabrasa.lovable.app/", VIDEO));
        assertFalse(allows(HOME, "https://ultrabrasa.lovable.app", VIDEO));
        assertFalse(allows("https://site.example", HOME, VIDEO));
        assertFalse(allows(HOME, null, VIDEO));
    }
    @Test public void rejectsInsecureAndLookalikeOrigins() {
        assertFalse(allows("http://ultraconnectbrasa.com.br", HOME, VIDEO));
        assertFalse(allows("https://ultraconnectbrasa.com.br:444", HOME, VIDEO));
        assertFalse(allows("https://ultraconnectbrasa.com.br.evil.example", HOME, VIDEO));
        assertFalse(allows("https://other@ultraconnectbrasa.com.br", HOME, VIDEO));
        assertFalse(allows("file:///sdcard/", HOME, VIDEO));
    }
    @Test public void deniesMicrophoneAndOtherResources() {
        assertFalse(allows(HOME, HOME, AUDIO));
        assertFalse(allows(HOME, HOME, AUDIO, VIDEO));
        assertFalse(allows(HOME, HOME, "android.webkit.resource.PROTECTED_MEDIA_ID"));
        assertFalse(allows(HOME, HOME));
    }
}
