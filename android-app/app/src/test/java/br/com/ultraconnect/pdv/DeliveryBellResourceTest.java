package br.com.ultraconnect.pdv;
import org.junit.Test;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import static org.junit.Assert.*;
public class DeliveryBellResourceTest {
    @Test public void bellIsThreeSecondPcmAndChannelWasVersioned() throws Exception {
        byte[] wav=Files.readAllBytes(Paths.get("src/main/res/raw/delivery_bell.wav"));
        ByteBuffer b=ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN);
        assertEquals("RIFF",new String(wav,0,4,java.nio.charset.StandardCharsets.US_ASCII));
        assertEquals("WAVE",new String(wav,8,4,java.nio.charset.StandardCharsets.US_ASCII));
        assertEquals(1,b.getShort(20));
        assertEquals(1,b.getShort(22));
        assertEquals(16,b.getShort(34));
        assertEquals(3.0,b.getInt(40)/(double)b.getInt(28),0.01);
        assertEquals("courier-delivery-alerts-v2",CourierMessagingService.CHANNEL);
    }
}
