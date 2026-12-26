package br.com.ultraconnect.pdv;
import org.junit.Test;
import static org.junit.Assert.*;

public class TrackingPolicyTest {
    @Test public void collectsOnlyWithConsentAndOpenShift() {
        assertTrue(TrackingPolicy.canCollect(true, true, true));
        assertFalse(TrackingPolicy.canCollect(false, true, true));
        assertFalse(TrackingPolicy.canCollect(true, false, true));
        assertFalse(TrackingPolicy.canCollect(true, true, false));
    }
    @Test public void doesNotReplayOldLocations() {
        assertTrue(TrackingPolicy.fresh(1000000, 1000000));
        assertFalse(TrackingPolicy.fresh(879999, 1000000));
        assertFalse(TrackingPolicy.fresh(1015001, 1000000));
    }
    @Test public void reacquiresSignalAfterOneMinuteWithoutFreshPosition() {
        assertTrue(TrackingPolicy.recent(940000, 1000000));
        assertFalse(TrackingPolicy.recent(939999, 1000000));
        assertFalse(TrackingPolicy.recent(1015001, 1000000));
    }
    @Test public void keepsTheMostAccurateRecentPosition() {
        assertTrue(TrackingPolicy.preferLocationValues(990000, 8, null, Float.NaN, 1000000));
        assertFalse(TrackingPolicy.preferLocationValues(995000, 80, 990000L, 8, 1000000));
        assertTrue(TrackingPolicy.preferLocationValues(995000, 5, 990000L, 8, 1000000));
        assertFalse(TrackingPolicy.preferLocationValues(900000, 1, 990000L, 8, 1000000));
        assertFalse(TrackingPolicy.preferLocationValues(995000, Float.NaN, 990000L, 8, 1000000));
    }
    @Test public void shortOfflineGraceDoesNotRemovePermissionOrCollectForever() {
        assertTrue(TrackingPolicy.canHoldOffline(true,1000,30000));
        assertFalse(TrackingPolicy.canHoldOffline(false,1000,30000));
        assertFalse(TrackingPolicy.canHoldOffline(true,1000,61001));
    }
    @Test public void sendsMovementAtFiveSecondsAndOtherFreshFixAtTen() {
        assertTrue(TrackingPolicy.shouldSend(999000,990000,1000000,5000,20));
        assertFalse(TrackingPolicy.shouldSend(999000,990000,1000000,4999,20));
        assertTrue(TrackingPolicy.shouldSend(999000,990000,1000000,10000,0));
        assertFalse(TrackingPolicy.shouldSend(999000,999000,1000000,10000,0));
        assertFalse(TrackingPolicy.preferLocationValues(999000,999,null,Float.NaN,1000000));
    }
}
