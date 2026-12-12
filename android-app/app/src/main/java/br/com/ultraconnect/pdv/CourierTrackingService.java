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
    private boolean listening;
    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location location) { if (approved && TrackingPolicy.preferLocation(location, latest, System.currentTimeMillis())) latest = location; }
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
        worker.scheduleWithFixedDelay(this::tick, 0, 30, TimeUnit.SECONDS);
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
        if (secret == null || !DeviceStore.consent(this)) { main.post(this::stopSelf); return; }
        try {
            JSONObject state = NativeApi.post(new JSONObject().put("action", "status"), secret);
            boolean enabled = state.optBoolean("enabled"); boolean shift = state.optBoolean("shift_open");
            approved = TrackingPolicy.canCollect(DeviceStore.consent(this), enabled, shift);
            if (!enabled) { DeviceStore.paused(this, true);DeviceStore.consent(this, false); main.post(this::stopSelf); return; }
            main.post(() -> {
                if (destroyed) return;
                if (approved) {
                    if (latest == null || !TrackingPolicy.recent(latest.getTime(), System.currentTimeMillis())) stopListening();
                    startListening();
                } else stopListening();
                getSystemService(NotificationManager.class).notify(ID, notification(!approved ? "Aguardando registrar a entrada do turno" : latest == null ? "Procurando sinal GPS · confira a localização do celular" : "GPS ativo durante o turno · toque para abrir"));
            });
            Location position = latest;
            if (approved && position != null && TrackingPolicy.fresh(position.getTime(), System.currentTimeMillis())) {
                JSONObject reply = NativeApi.post(new JSONObject().put("action", "location").put("latitude", position.getLatitude())
                    .put("longitude", position.getLongitude()).put("accuracy", position.hasAccuracy() ? position.getAccuracy() : 100000)
                    .put("observedAt", Instant.ofEpochMilli(position.getTime()).toString()), secret);
                if (!reply.optBoolean("tracking")) { approved = false; main.post(this::stopListening); }
            }
        } catch (NativeApi.Unauthorized error) { DeviceStore.consent(this, false); approved = false; main.post(this::stopSelf); }
        catch (Exception error) {
            // No offline queue: stop acquisition until a fresh authorization check.
            approved = false;
            main.post(() -> { if (!destroyed) { stopListening(); getSystemService(NotificationManager.class).notify(ID, notification("Sem conexão · tentando recuperar o GPS")); } });
        }
    }
    private void startListening() {
        if (listening || destroyed || !approved) return;
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) { DeviceStore.consent(this, false); stopSelf(); return; }
        try {
            boolean gps = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED && manager.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean network = manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            if (gps) manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000, 0, listener, Looper.getMainLooper());
            if (network) manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 10000, 0, listener, Looper.getMainLooper());
            listening = gps || network;
        } catch (SecurityException error) { DeviceStore.consent(this, false); stopSelf(); }
    }
    private void reconcileProviders() {
        if (destroyed) return;
        stopListening();
        if (approved) startListening();
    }
    private void stopListening() { if (manager != null) manager.removeUpdates(listener); listening = false; latest = null; }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        destroyed = true; approved = false; stopListening(); worker.shutdown(); main.removeCallbacksAndMessages(null);
        stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy();
    }
}