package br.com.ultraconnect.pdv;

import android.location.Location;

final class TrackingPolicy {
    static boolean canCollect(boolean consent, boolean enabled, boolean shiftOpen) {
        return consent && enabled && shiftOpen;
    }
    static boolean fresh(long observedAt, long now) {
        return observedAt >= now - 120000 && observedAt <= now + 15000;
    }
    static boolean recent(long observedAt, long now) {
        return observedAt >= now - 60000 && observedAt <= now + 15000;
    }
    static boolean preferLocation(Location candidate, Location current, long now) {
        if (candidate == null) return false;
        return preferLocationValues(candidate.getTime(), candidate.hasAccuracy() ? candidate.getAccuracy() : Float.NaN,
            current == null ? null : current.getTime(), current == null ? Float.NaN : current.hasAccuracy() ? current.getAccuracy() : Float.NaN, now);
    }
    static boolean preferLocationValues(long candidateTime, float candidateAccuracy, Long currentTime, float currentAccuracy, long now) {
        if (!recent(candidateTime, now)) return false;
        if (currentTime == null || !recent(currentTime, now)) return true;
        if (candidateTime + 10000 < currentTime) return false;
        if (Float.isNaN(candidateAccuracy)) return false;
        if (Float.isNaN(currentAccuracy)) return true;
        return candidateAccuracy <= currentAccuracy
            || (candidateTime - currentTime >= 30000 && candidateAccuracy <= currentAccuracy * 1.5f);
    }
}