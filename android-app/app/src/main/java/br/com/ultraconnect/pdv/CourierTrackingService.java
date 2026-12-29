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
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.PowerManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public class CourierTrackingService extends Service {
    private static final String CHANNEL = "courier-gps";
    private static final int ID = 4103;
    private static volatile boolean running;
    static boolean isRunning() { return running; }
    static final String PAUSE = "br.com.ultraconnect.pdv.PAUSE_GPS";
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private LocationManager manager;
    private ConnectivityManager connectivity;
    private PowerManager.WakeLock shiftWakeLock;
    private long wakeRenewed = -1;
    private boolean networkRegistered;
    private final AtomicBoolean reconnectQueued = new AtomicBoolean();
    // This callback belongs to the service, not the Activity/WebView. Retry promptly on network recovery.
    private final ConnectivityManager.NetworkCallback networkCallback = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network network) {
            if (destroyed || !reconnectQueued.compareAndSet(false, true)) return;
            try {
                worker.execute(() -> { try { tick(); } finally { reconnectQueued.set(false); } });
            } catch (java.util.concurrent.RejectedExecutionException ignored) { reconnectQueued.set(false); }
        }
    };
    private final Runnable watchdog = new Runnable() {
        @Override public void run() {
            if (destroyed) return;
            if (!DeviceStore.consent(CourierTrackingService.this) || !hasPermission() || !notificationsAllowed(CourierTrackingService.this)) {
                approved = false;
                stopListening();
                stopSelf();
                return;
            }
            // The grace deadline is checked even when HTTP is stalled. The service remains
            // alive to reconnect, but no positions are retained while authorization is stale.
            if (TrackingPolicy.canHoldOffline(approved,lastConfirmation,SystemClock.elapsedRealtime())) {
                startListening();
                renewWakeLock();
            } else {
                approved = false;
                stopListening();
            }
            main.postDelayed(this, 5000);
        }
    };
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
        try {
            startForeground(ID, notification("Conferindo autorização e turno…"));
        } catch (SecurityException | IllegalStateException error) {
            // Android may reject a restart after system permission changes. Do not crash
            // or attempt hidden/background permission escalation.
            stopSelf();
            return;
        }
        if (!canRunService()) {
            stopSelf();
            return;
        }
        running = true;
        PowerManager power = getSystemService(PowerManager.class);
        if (power != null) {
            shiftWakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Ultraconnect:turno-gps");
            shiftWakeLock.setReferenceCounted(false);
        }
        worker.scheduleWithFixedDelay(this::tick, 0, 5, TimeUnit.SECONDS);
        connectivity = getSystemService(ConnectivityManager.class);
        if (connectivity != null) {
            try { connectivity.registerDefaultNetworkCallback(networkCallback); networkRegistered = true; }
            catch (RuntimeException ignored) { /* Periodic retries are still active. */ }
        }
        main.post(watchdog);
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (!running || !canRunService()) {
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (intent != null && PAUSE.equals(intent.getAction())) {
            String secret = DeviceStore.secret(this);
            worker.execute(() -> {
                try {
                    NativeApi.post(new JSONObject().put("action", "pause"), secret);
                    if (destroyed || secret == null || !secret.equals(DeviceStore.secret(this))) return;
                    DeviceStore.paused(this, true);DeviceStore.consent(this, false); approved = false;
                    main.post(this::stopListening);
                    main.post(this::stopSelf);
                } catch (NativeApi.ShiftRequired error) {
                    main.post(() -> { if (!destroyed) getSystemService(NotificationManager.class).notify(ID, notification("GPS obrigatório até registrar a saída")); });
                } catch (Exception ignored) { /* Keep collecting when deactivation cannot be confirmed. */ }
            });
        }
        // A system recreation starts without a fix or approved shift; tick must revalidate.
        return START_STICKY;
    }
    // Removing a recent task does not terminate the authorized foreground service.
    // Explicit logout, clock-out, permission revocation and Android Force Stop still stop it.
    private void tick() {
        if (destroyed) return;
        String secret = DeviceStore.secret(this);
        if (secret == null || !DeviceStore.consent(this) || !hasPermission() || !notificationsAllowed(this)) {
            approved = false;main.post(this::stopSelf);return;
        }
        try {
            long elapsed=SystemClock.elapsedRealtime(), now=System.currentTimeMillis();
            Location position=latest;
            boolean send=TrackingPolicy.canHoldOffline(approved,lastConfirmation,elapsed)&&position!=null&&TrackingPolicy.shouldSend(position.getTime(),lastSent==null?Long.MIN_VALUE:lastSent.getTime(),now,elapsed-lastSentElapsed,lastSent==null?Double.POSITIVE_INFINITY:lastSent.distanceTo(position));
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
            // Missing flags are a malformed/temporary response, not a confirmed revocation.
            if (!(state.opt("enabled") instanceof Boolean) || !(state.opt("shift_open") instanceof Boolean)
                || !(state.opt("tracking") instanceof Boolean)) throw new java.io.IOException("Estado GPS inválido");
            lastConfirmation=SystemClock.elapsedRealtime();
            boolean enabled=state.getBoolean("enabled"),shift=state.getBoolean("shift_open");
            approved=TrackingPolicy.canCollect(DeviceStore.consent(this),enabled,shift);
            if(!enabled){DeviceStore.paused(this,true);DeviceStore.consent(this,false);main.post(this::stopSelf);return;}
            if(send&&approved&&state.optBoolean("tracking")){lastSent=position;lastSentElapsed=lastConfirmation;}
            if(!approved){lastSent=null;lastSentElapsed=-10000;}
            main.post(()->{
                if(destroyed)return;
                if(approved){startListening();renewWakeLock();}else stopListening();
                getSystemService(NotificationManager.class).notify(ID,notification(!approved?"Aguardando registrar a entrada do turno":latest==null||!TrackingPolicy.recent(latest.getTime(),System.currentTimeMillis())?"Procurando sinal GPS · confira a localização do celular":"GPS ativo durante o turno · toque para abrir"));
            });
        } catch(NativeApi.Unauthorized error){
            if(destroyed || !secret.equals(DeviceStore.secret(this)))return;
            DeviceStore.consent(this,false);approved=false;main.post(this::stopSelf);
        } catch(Exception error){
            // Keep only the newest in-memory fix during a brief outage, never replay or queue old positions.
            if(!TrackingPolicy.canHoldOffline(approved,lastConfirmation,SystemClock.elapsedRealtime()))approved=false;
            main.post(()->{if(!destroyed){if(!approved)stopListening();getSystemService(NotificationManager.class).notify(ID,notification(approved?"Sem internet · GPS ativo, aguardando reconexão":"Sem conexão · aguardando confirmação do turno"));}});
        }
    }
    private boolean canRunService() {
        return TrackingPolicy.canRunService(DeviceStore.secret(this) != null, DeviceStore.consent(this), hasPermission(), notificationsAllowed(this));
    }
    static boolean notificationsAllowed(android.content.Context context) {
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = notifications.getNotificationChannel(CHANNEL);
        return notifications.areNotificationsEnabled() && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }
    private void renewWakeLock() {
        if (shiftWakeLock == null || !approved || !listening) return;
        long elapsed = SystemClock.elapsedRealtime();
        if (!shiftWakeLock.isHeld() || elapsed - wakeRenewed >= 30000) {
            // Always timed: even if Android suspends callbacks, no indefinitely held lock.
            shiftWakeLock.acquire(60000);
            wakeRenewed = elapsed;
        }
    }
    private void releaseWakeLock() {
        if (shiftWakeLock != null && shiftWakeLock.isHeld()) shiftWakeLock.release();
        wakeRenewed = -1;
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
        } catch (SecurityException error) {
            if (!hasPermission()) DeviceStore.consent(this, false);
            approved = false;
            stopListening();
            stopSelf();
        } catch (IllegalArgumentException error) {
            // Provider may disappear between availability check and registration.
            // Retry on the next watchdog tick without revoking consent.
            stopListening();
        }
    }
    private void reconcileProviders() {
        if (destroyed) return;
        // Only actual provider changes require re-registration; a slow fix does not.
        if (manager != null) manager.removeUpdates(listener); listening = false;
        if (approved) startListening();
    }
    private void stopListening() { releaseWakeLock(); if (manager != null) { try { manager.removeUpdates(listener); } catch (SecurityException ignored) {} } listening = false; listeningGps=false;listeningNetwork=false; requestedGpsInterval=-1; lastGoodSatelliteAt=null; latest = null; }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        running = false; destroyed = true; approved = false; stopListening();
        if (networkRegistered && connectivity != null) {
            connectivity.unregisterNetworkCallback(networkCallback); networkRegistered = false;
        }
        worker.shutdownNow(); main.removeCallbacksAndMessages(null);
        stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy();
    }
}