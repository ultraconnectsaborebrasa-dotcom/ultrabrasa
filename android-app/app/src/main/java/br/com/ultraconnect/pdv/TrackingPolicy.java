package br.com.ultraconnect.pdv;
import android.location.Location;
final class TrackingPolicy {
    static final long OFFLINE_GRACE_MS=60000;
    static boolean canCollect(boolean consent, boolean enabled, boolean shiftOpen) { return consent && enabled && shiftOpen; }
    static boolean fresh(long observedAt,long now){return observedAt>=now-120000&&observedAt<=now+15000;}
    static boolean recent(long observedAt,long now){return observedAt>=now-60000&&observedAt<=now+15000;}
    static boolean canHoldOffline(boolean approved,long confirmed,long elapsed){return approved&&confirmed>=0&&elapsed>=confirmed&&elapsed-confirmed<=OFFLINE_GRACE_MS;}
    static boolean shouldSend(long observed,long previous,long now,long elapsedSinceSend,double distance){
        return recent(observed,now)&&observed>previous&&(elapsedSinceSend>=10000||(elapsedSinceSend>=5000&&distance>=8));
    }
    static boolean preferLocation(Location candidate,Location current,long now){
        if(candidate==null||!candidate.hasAccuracy()||!Double.isFinite(candidate.getLatitude())||!Double.isFinite(candidate.getLongitude())||Math.abs(candidate.getLatitude())>90||Math.abs(candidate.getLongitude())>180)return false;
        if(!preferLocationValues(candidate.getTime(),candidate.getAccuracy(),current==null?null:current.getTime(),current==null?Float.NaN:current.getAccuracy(),now))return false;
        if(current!=null&&recent(current.getTime(),now)){
            double seconds=Math.max(1,(candidate.getTime()-current.getTime())/1000.0);
            // Reject implausible displacement after allowing for both accuracy radii (motorcycle speed + uncertainty).
            if(current.distanceTo(candidate)>55*seconds+current.getAccuracy()+candidate.getAccuracy()+30)return false;
        }
        return true;
    }
    static boolean preferLocationValues(long candidateTime,float candidateAccuracy,Long currentTime,float currentAccuracy,long now){
        if(!recent(candidateTime,now)||!Float.isFinite(candidateAccuracy)||candidateAccuracy<0||candidateAccuracy>150)return false;
        if(currentTime==null||!recent(currentTime,now))return true;
        if(candidateTime<=currentTime)return false;
        if(!Float.isFinite(currentAccuracy))return true;
        if(candidateAccuracy<=Math.max(20,currentAccuracy*1.5f))return true;
        return candidateTime-currentTime>=20000&&candidateAccuracy<=Math.max(40,currentAccuracy*2);
    }
}
