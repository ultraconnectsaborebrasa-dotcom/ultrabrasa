package br.com.ultraconnect.pdv;
import android.location.Location;
import android.location.LocationManager;
final class TrackingPolicy {
    static final long OFFLINE_GRACE_MS=60000;
    static final float GOOD_ACCURACY=30f, MAX_ACCURACY=60f;
    static final long GOOD_FIX_AGE_MS=20000, ACQUIRE_INTERVAL_MS=2000, NORMAL_INTERVAL_MS=5000;
    static boolean goodFix(long time,float accuracy,long now){return time>=now-GOOD_FIX_AGE_MS&&time<=now+15000&&Float.isFinite(accuracy)&&accuracy>0&&accuracy<=GOOD_ACCURACY;}
    static long gpsInterval(Long lastGoodSatelliteAt,long now){return lastGoodSatelliteAt!=null&&goodFix(lastGoodSatelliteAt,GOOD_ACCURACY,now)?NORMAL_INTERVAL_MS:ACQUIRE_INTERVAL_MS;}
    static boolean canRunService(boolean linked, boolean consent, boolean permission, boolean notifications) {
        return linked && consent && permission && notifications;
    }
    static boolean canCollect(boolean consent, boolean enabled, boolean shiftOpen) { return consent && enabled && shiftOpen; }
    static boolean fresh(long observedAt,long now){return observedAt>=now-120000&&observedAt<=now+15000;}
    static boolean recent(long observedAt,long now){return observedAt>=now-60000&&observedAt<=now+15000;}
    static boolean canHoldOffline(boolean approved,long confirmed,long elapsed){return approved&&confirmed>=0&&elapsed>=confirmed&&elapsed-confirmed<=OFFLINE_GRACE_MS;}
    static boolean shouldSend(long observed,long previous,long now,long elapsedSinceSend,double distance){
        return recent(observed,now)&&observed>previous&&(elapsedSinceSend>=10000||(elapsedSinceSend>=5000&&distance>=8));
    }
    static boolean preferLocation(Location candidate,Location current,long now){
        if(candidate==null||!candidate.hasAccuracy()||!Double.isFinite(candidate.getLatitude())||!Double.isFinite(candidate.getLongitude())||Math.abs(candidate.getLatitude())>90||Math.abs(candidate.getLongitude())>180)return false;
        if(!preferLocationValues(candidate.getTime(),candidate.getAccuracy(),LocationManager.GPS_PROVIDER.equals(candidate.getProvider()),current==null?null:current.getTime(),current==null?Float.NaN:current.getAccuracy(),current!=null&&LocationManager.GPS_PROVIDER.equals(current.getProvider()),now))return false;
        if(current!=null&&recent(current.getTime(),now)){
            double seconds=Math.max(1,(candidate.getTime()-current.getTime())/1000.0);
            // Reject implausible displacement after allowing for both accuracy radii (motorcycle speed + uncertainty).
            if(current.distanceTo(candidate)>55*seconds+current.getAccuracy()+candidate.getAccuracy()+30)return false;
        }
        return true;
    }
    static boolean preferLocationValues(long candidateTime,float candidateAccuracy,Long currentTime,float currentAccuracy,long now){
        return preferLocationValues(candidateTime,candidateAccuracy,false,currentTime,currentAccuracy,false,now);
    }
    static boolean preferLocationValues(long candidateTime,float candidateAccuracy,boolean satellite,Long currentTime,float currentAccuracy,boolean currentSatellite,long now){
        if(!recent(candidateTime,now)||!Float.isFinite(candidateAccuracy)||candidateAccuracy<=0||candidateAccuracy>MAX_ACCURACY)return false;
        if(currentTime==null||!recent(currentTime,now))return true;
        if(candidateTime<=currentTime)return false;
        if(!Float.isFinite(currentAccuracy)||currentAccuracy<=0||currentAccuracy>MAX_ACCURACY)return true;
        if(goodFix(currentTime,currentAccuracy,now)){
            // Keep a recent accurate satellite fix rather than substituting a network fix.
            if(currentSatellite&&!satellite)return false;
            if(candidateAccuracy>GOOD_ACCURACY)return false;
            if(satellite&&!currentSatellite)return true;
            return candidateAccuracy<=Math.max(20,currentAccuracy*1.5f)||candidateTime-currentTime>=10000;
        }
        if(candidateAccuracy<=GOOD_ACCURACY)return true;
        // Coarse fallback is allowed only as a better fix or after the last fix ages.
        return candidateAccuracy<=currentAccuracy||candidateTime-currentTime>=GOOD_FIX_AGE_MS;
    }
}
