package br.com.ultraconnect.pdv;
import org.junit.Test;
import static org.junit.Assert.*;

public class GpsHandoffTest {
    private final String payload = "courier-device=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&activate=0";
    @Test public void acceptsOnlyInternalHttpsFragments() {
        assertEquals(payload, GpsHandoff.fragment("https://ultraconnectbrasa.com.br/android-login#" + payload));
        assertNull(GpsHandoff.fragment("https://evil.example/android-login#" + payload));
        assertNull(GpsHandoff.fragment("http://ultraconnectbrasa.com.br/android-login#" + payload));
        assertNull(GpsHandoff.fragment("https://ultraconnectbrasa.com.br:444/android-login#" + payload));
        assertNull(GpsHandoff.fragment("https://ultraconnectbrasa.com.br/?token=x#" + payload));
        assertNull(GpsHandoff.fragment("https://ultraconnectbrasa.com.br/android-login#courier-device=123&activate=0"));
        assertEquals("courier-gps=pause", GpsHandoff.fragment("https://ultraconnectbrasa.com.br/android-login#courier-gps=pause"));
        assertEquals("courier-gps=stop", GpsHandoff.fragment("https://ultraconnectbrasa.com.br/android-login#courier-gps=stop"));
    }
    @Test public void neverOverridesExplicitPauseAutomatically() {
        assertTrue(GpsHandoff.shouldActivate(false, false));
        assertFalse(GpsHandoff.shouldActivate(true, false));
        assertTrue(GpsHandoff.shouldActivate(true, true));
    }
}