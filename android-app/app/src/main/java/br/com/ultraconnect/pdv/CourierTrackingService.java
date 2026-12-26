package br.com.ultraconnect.pdv;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class CourierTrackingService extends Service {
    private static final String CHANNEL = "courier-gps";
    private static final int ID = 4103;
    static final String PAUSE = "br.com.ultraconnect.pdv.PAUSE_GPS";
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private LocationManager manager;
    private volatile Location latest;
    private volatile boolean destroyed;
    private volatile boolean approved;
    private boolean listening, listeningGps, listeningNetwork;
    private long requestedGpsInterval = -1;
    private Long lastGoodSatelliteAt;
    private volatile long lastConfirmation = -1;
    private long lastSentElapsed = -10000;
    private Location lastSent;
    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location location) {
            if (!TrackingPolicy.canHoldOffline(approved,lastConfirmation,SystemClock.elapsedRealtime()) || !DeviceStore.consent(CourierTrackingService.this)) return;
            long now = System.currentTimeMillis();
            if (TrackingPolicy.preferLocation(location, latest, now)) {
                latest = location;
                if (LocationManager.GPS_PROVIDER.equals(location.getProvider()) && TrackingPolicy.goodFix(location.getTime(), location.getAccuracy(), now)) {
                    lastGoodSatelliteAt = location.getTime();
                }
            }
        }
        @Override public void onProviderEnabled(String provider) { reconcileProviders(); }
        @Override public void onProviderDisabled(String provider) { reconcileProviders(); }
    };
    private Notification notification(String text) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("Ultraconnect · localização obrigatória").setContentText(text).setContentIntent(open)
            .setOngoing(true).setOnlyAlertOnce(true).build();
    }
    @Override public void onCreate() {
        super.onCreate();
        manager = (LocationManager) getSystemService(LOCATION_SERVICE);
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Localização durante o turno", NotificationManager.IMPORTANCE_LOW));
        startForeground(ID, notification("Conferindo autorização e turno…"));
        worker.scheduleWithFixedDelay(this::tick, 0, 5, TimeUnit.SECONDS);
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && PAUSE.equals(intent.getAction())) {
            String secret = DeviceStore.secret(this);
            worker.execute(() -> {
                try {
                    NativeApi.post(new JSONObject().put("action", "pause"), secret);
                    DeviceStore.paused(this, true);DeviceStore.consent(this, false); approved = false;
                    main.post(this::stopListening);
                    main.post(this::stopSelf);
                } catch (NativeApi.ShiftRequired error) {
                    main.post(() -> { if (!destroyed) getSystemService(NotificationManager.class).notify(ID, notification("GPS obrigatório até registrar a saída")); });
                } catch (Exception ignored) { /* Keep collecting when deactivation cannot be confirmed. */ }
            });
        }
        return START_NOT_STICKY;
    }
    /** Ao fechar o aplicativo (remover da lista de recentes), o GPS para. Minimizado continua. */
    @Override public void onTaskRemoved(Intent rootIntent) { stopListening(); stopSelf(); super.onTaskRemoved(rootIntent); }
    private void tick() {
        if (destroyed) return;
        String secret = DeviceStore.secret(this);
        if (secret == null || !DeviceStore.consent(this) || !hasPermission()) {
            approved = false;main.post(this::stopSelf);return;
        }
        try {
            long elapsed=SystemClock.elapsedRealtime(), now=System.currentTimeMillis();
            Location position=latest;
            boolean send=approved&&position!=null&&TrackingPolicy.shouldSend(position.getTime(),lastSent==null?Long.MIN_VALUE:lastSent.getTime(),now,elapsed-lastSentElapsed,lastSent==null?Double.POSITIVE_INFINITY:lastSent.distanceTo(position));
            JSONObject state;
            if(send) {
                state=NativeApi.post(new JSONObject().put("action","location").put("latitude",position.getLatitude())
                    .put("longitude",position.getLongitude()).put("accuracy",position.getAccuracy())
                    .put("observedAt",Instant.ofEpochMilli(position.getTime()).toString()),secret);
            } else {
                // Every upload already validates the open shift on the server. Avoid redundant status requests.
                if(lastConfirmation>=0&&elapsed-lastConfirmation<10000)return;
                state=NativeApi.post(new JSONObject().put("action","status"),secret);
            }
            if(destroyed||!DeviceStore.consent(this)||!secret.equals(DeviceStore.secret(this)))return;
            lastConfirmation=SystemClock.elapsedRealtime();
            boolean enabled=state.optBoolean("enabled"),shift=state.optBoolean("shift_open");
            approved=TrackingPolicy.canCollect(DeviceStore.consent(this),enabled,shift);
            if(!enabled){DeviceStore.paused(this,true);DeviceStore.consent(this,false);main.post(this::stopSelf);return;}
            if(send&&approved&&state.optBoolean("tracking")){lastSent=position;lastSentElapsed=lastConfirmation;}
            if(!approved){lastSent=null;lastSentElapsed=-10000;}
            main.post(()->{
                if(destroyed)return;
                if(approved)startListening();else stopListening();
                getSystemService(NotificationManager.class).notify(ID,notification(!approved?"Aguardando registrar a entrada do turno":latest==null||!TrackingPolicy.recent(latest.getTime(),System.currentTimeMillis())?"Procurando sinal GPS · confira a localização do celular":"GPS ativo durante o turno · toque para abrir"));
            });
        } catch(NativeApi.Unauthorized error){
            if(secret.equals(DeviceStore.secret(this)))DeviceStore.consent(this,false);approved=false;main.post(this::stopSelf);
        } catch(Exception error){
            // Keep only the newest in-memory fix during a brief outage, never replay or queue old positions.
            if(!TrackingPolicy.canHoldOffline(approved,lastConfirmation,SystemClock.elapsedRealtime()))approved=false;
            main.post(()->{if(!destroyed){if(!approved)stopListening();getSystemService(NotificationManager.class).notify(ID,notification(approved?"Sem internet · GPS ativo, aguardando reconexão":"Sem conexão · aguardando confirmação do turno"));}});
        }
    }
    private boolean hasPermission(){return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    private void startListening() {
        if (destroyed || !approved) return;
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) { DeviceStore.consent(this, false); stopSelf(); return; }
        try {
            boolean gps = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED && manager.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean network = manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            long interval = TrackingPolicy.gpsInterval(lastGoodSatelliteAt,System.currentTimeMillis());
            if(listening&&gps==listeningGps&&network==listeningNetwork){
                // Updating the same provider/listener changes its request without stopping the receiver.
                if(gps&&requestedGpsInterval!=interval){
                    manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,interval,0,listener,Looper.getMainLooper());
                    requestedGpsInterval=interval;
                }
                return;
            }
            if(listening)manager.removeUpdates(listener);
            listeningGps=gps;listeningNetwork=network;
            if (gps) manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, interval, 0, listener, Looper.getMainLooper());
            requestedGpsInterval=gps?interval:-1;
            if (network) manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 10000, 0, listener, Looper.getMainLooper());
            listening = gps || network;
        } catch (SecurityException error) { DeviceStore.consent(this, false); stopSelf(); }
    }
    private void reconcileProviders() {
        if (destroyed) return;
        // Only actual provider changes require re-registration; a slow fix does not.
        if (manager != null) manager.removeUpdates(listener); listening = false;
        if (approved) startListening();
    }
    private void stopListening() { if (manager != null) manager.removeUpdates(listener); listening = false; listeningGps=false;listeningNetwork=false; requestedGpsInterval=-1; lastGoodSatelliteAt=null; latest = null; }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        destroyed = true; approved = false; stopListening(); worker.shutdown(); main.removeCallbacksAndMessages(null);
        stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy();
    }
}