package br.com.ultraconnect.pdv;

import org.junit.Test;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import java.io.File;
import static org.junit.Assert.*;

public class TrackingServiceManifestTest {
    @Test public void locationServiceIsPrivateAndIndependentOfTheRecentTask() throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        NodeList services = factory.newDocumentBuilder().parse(new File("src/main/AndroidManifest.xml")).getElementsByTagName("service");
        String ns = "http://schemas.android.com/apk/res/android";
        Element tracking = null;
        for (int i=0;i<services.getLength();i++) {
            Element service=(Element)services.item(i);
            if (".CourierTrackingService".equals(service.getAttributeNS(ns,"name"))) tracking=service;
        }
        assertNotNull(tracking);
        assertEquals("false",tracking.getAttributeNS(ns,"exported"));
        assertEquals("false",tracking.getAttributeNS(ns,"stopWithTask"));
        assertEquals("location",tracking.getAttributeNS(ns,"foregroundServiceType"));
    }
}
