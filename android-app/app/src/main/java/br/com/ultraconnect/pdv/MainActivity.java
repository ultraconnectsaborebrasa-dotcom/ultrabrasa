package br.com.ultraconnect.pdv;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ImageButton;
import android.widget.TextView;
import android.app.NotificationManager;
import org.json.JSONObject;
import java.security.SecureRandom;

public class MainActivity extends Activity {
    private static final String HOME = "https://ultraconnectbrasa.com.br/";
    private static final int LOCATION_PERMISSION_REQUEST = 4102;
    private static final int NATIVE_LOCATION_REQUEST = 4104;
    private static final int NOTIFICATION_REQUEST = 4105;
    private static final int DELIVERY_NOTIFICATION_REQUEST = 4106;
    private static final int CAMERA_PERMISSION_REQUEST = 4107;
    private WebView web;
    private ProgressBar progress;
    private boolean showingError;
    private int gpsGeneration;
    private int permissionGeneration;
    private boolean gpsPermissionInFlight;
    private boolean resumeInFlight;
    private boolean bindingInFlight;
    private boolean pendingActivation;
    private boolean resumed;
    private android.widget.Toast backNotice;
    private final java.util.concurrent.ExecutorService gpsBinding = java.util.concurrent.Executors.newSingleThreadExecutor();
    private final LoginHandoff login = new LoginHandoff();
    private String pendingLocationOrigin;
    private GeolocationPermissions.Callback pendingLocationCallback;
    private PermissionRequest pendingCameraRequest;
    private boolean cameraPermissionInFlight;
    private Integer deferredGpsGeneration;
    private final android.os.Handler gpsRecovery = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable gpsRecoveryTick = new Runnable() {
        @Override public void run() {
            if (isFinishing() || isDestroyed()) return;
            if(pendingActivation && !bindingInFlight && hasLocationPermission() && !DeviceStore.consent(MainActivity.this)) activateGps();
            else startGpsService();
            gpsRecovery.postDelayed(this, 10000);
        }
    };

    private boolean trusted(Uri uri) {
        if (!"https".equalsIgnoreCase(uri.getScheme()) || (uri.getPort() != -1 && uri.getPort() != 443)) return false;
        String host = uri.getHost();
        return host != null && (
            "ultraconnectbrasa.com.br".equalsIgnoreCase(host)
            || "www.ultraconnectbrasa.com.br".equalsIgnoreCase(host)
            || "ultrabrasa.lovable.app".equalsIgnoreCase(host)
        );
    }

    private boolean hasCameraPermission() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean canGrantCamera(PermissionRequest request) {
        return request != null && web != null && !isFinishing() && !isDestroyed()
            && CameraAccessPolicy.allows(request.getOrigin().toString(), web.getUrl(), request.getResources(), PermissionRequest.RESOURCE_VIDEO_CAPTURE);
    }

    private void finishCameraRequest(boolean allow) {
        PermissionRequest request = pendingCameraRequest;
        pendingCameraRequest = null;
        if (request == null) return;
        if (allow && hasCameraPermission() && canGrantCamera(request)) {
            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            request.deny();
        }
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void clearPendingLocation(boolean allow) {
        if (pendingLocationCallback != null && pendingLocationOrigin != null) {
            pendingLocationCallback.invoke(pendingLocationOrigin, allow, allow);
        }
        pendingLocationCallback = null;
        pendingLocationOrigin = null;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        LinearLayout toolbar = new LinearLayout(this);
        TextView label = new TextView(this); label.setText("Ultraconnect Entregas");
        label.setPadding(16, 8, 8, 8);
        toolbar.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
        ImageButton gps = new ImageButton(this); gps.setImageResource(android.R.drawable.ic_menu_mylocation);
        gps.setContentDescription("GPS em segundo plano"); gps.setOnClickListener(view -> showGps());
        int targetSize = Math.round(48 * getResources().getDisplayMetrics().density);
        toolbar.addView(gps, new LinearLayout.LayoutParams(targetSize, targetSize));
        ImageButton bell = new ImageButton(this); bell.setImageResource(android.R.drawable.ic_dialog_info);
        bell.setContentDescription("Avisos de entregas"); bell.setOnClickListener(view -> showDeliveryNotifications());
        toolbar.addView(bell, new LinearLayout.LayoutParams(targetSize, targetSize));
        CourierMessagingService.channel(this);
        layout.addView(toolbar);
        // Handle system bars and keyboard on Android 15 edge-to-edge.
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            layout.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        layout.addView(progress, new LinearLayout.LayoutParams(-1, 6));
        web = new WebView(this);
        layout.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(layout);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSafeBrowsingEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " UltraconnectEntregas/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value == 100 ? View.GONE : View.VISIBLE);
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (!canGrantCamera(request) || pendingCameraRequest != null || cameraPermissionInFlight || gpsPermissionInFlight || pendingLocationCallback != null) {
                    request.deny();
                    return;
                }
                pendingCameraRequest = request;
                if (hasCameraPermission()) {
                    finishCameraRequest(true);
                    return;
                }
                cameraPermissionInFlight = true;
                try {
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_REQUEST);
                } catch (RuntimeException error) {
                    cameraPermissionInFlight = false;
                    finishCameraRequest(false);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCameraRequest == request) pendingCameraRequest = null;
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!trusted(Uri.parse(origin))) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, true);
                    return;
                }
                if (pendingLocationCallback != null || cameraPermissionInFlight || gpsPermissionInFlight || DeviceStore.prompted(MainActivity.this,"location")) {
                    callback.invoke(origin, false, false);
                    return;
                }
                pendingLocationOrigin = origin;
                pendingLocationCallback = callback;
                DeviceStore.markPrompted(MainActivity.this,"location");
                requestPermissions(new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                }, LOCATION_PERMISSION_REQUEST);
            }
            @Override public void onGeolocationPermissionsHidePrompt() {
                clearPendingLocation(false);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String gpsFragment = GpsHandoff.fragment(uri.toString());
                if (request.isForMainFrame() && trusted(Uri.parse(view.getUrl() == null ? HOME : view.getUrl())) && gpsFragment != null) {
                    if ("courier-gps=pause".equals(gpsFragment)) pauseGps();
                    else if ("courier-gps=stop".equals(gpsFragment)) { gpsGeneration++;bindingInFlight=false;pendingActivation=false;DeviceStore.consent(MainActivity.this, false);stopService(new Intent(MainActivity.this, CourierTrackingService.class)); }
                    else bindAutomatically(gpsFragment.substring(15, 47), gpsFragment.endsWith("=1"));
                    return true;
                }
                if (request.isForMainFrame() && trusted(uri) && "/android-login".equals(uri.getPath()) && "1".equals(uri.getQueryParameter("native"))) {
                    beginGoogleLogin(); return true;
                }
                if (trusted(uri)) return false;
                // A subframe must never launch an external application or browser.
                if (!request.isForMainFrame()) return true;
                if ("https".equalsIgnoreCase(uri.getScheme()) || "mailto".equalsIgnoreCase(uri.getScheme()) || "tel".equalsIgnoreCase(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException e) { showError("Não foi encontrado um aplicativo para abrir esse link."); }
                }
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                finishCameraRequest(false);
                if (!trusted(Uri.parse(url))) { view.stopLoading(); return; }
                progress.setVisibility(View.VISIBLE);
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel(); showError("Não foi possível verificar a conexão segura. Confira a data do celular e sua internet.");
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showError("Sem conexão com o PDV. Confira sua internet e tente novamente.");
            }
        });
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
        if (Intent.ACTION_VIEW.equals(getIntent().getAction())) receiveLogin(getIntent());
    }

    private void beginGoogleLogin() {
        new Thread(() -> {
            try {
                String url = login.begin(System.currentTimeMillis());
                runOnUiThread(() -> {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (android.content.ActivityNotFoundException error) { showError("Instale ou ative um navegador para entrar com Google."); }
                });
            } catch (Exception error) { runOnUiThread(() -> showError("Não foi possível iniciar o login seguro. Tente novamente.")); }
        }, "google-login").start();
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (CourierMessagingService.OPEN.equals(intent.getAction())) { web.loadUrl(HOME); return; }
        receiveLogin(intent);
    }
    private void receiveLogin(Intent intent) {
        Uri uri = intent.getData();
        if (uri == null || !"ultraconnect-entregas".equals(uri.getScheme()) || !"login".equals(uri.getHost())) return;
        String envelope = intent.getStringExtra("envelope");
        intent.removeExtra("envelope"); intent.setData(null);
        new Thread(() -> {
            try {
                String session = login.consume(envelope, System.currentTimeMillis());
                JSONObject tokens = new JSONObject(session);
                if (tokens.optString("access_token").length() < 20 || tokens.optString("refresh_token").length() < 10) throw new SecurityException();
                String fragment = LoginHandoff.encode(session.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                runOnUiThread(() -> { if (!isFinishing()) web.loadUrl(HOME + "android-login#session=" + fragment); });
            } catch (Exception error) { runOnUiThread(() -> showError("O retorno do Google expirou ou não pertence a este aparelho. Toque em Continuar com Google e tente novamente.")); }
        }, "google-return").start();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_REQUEST) {
            cameraPermissionInFlight = false;
            finishCameraRequest(hasCameraPermission());
            Integer deferred = deferredGpsGeneration;
            deferredGpsGeneration = null;
            if (deferred != null && deferred == gpsGeneration && !isFinishing() && !isDestroyed()) activateGps();
            return;
        }
        if (requestCode == DELIVERY_NOTIFICATION_REQUEST) {
            if (android.os.Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) showDeliveryNotifications();
            return;
        }
        if (requestCode == NATIVE_LOCATION_REQUEST) {
            gpsPermissionInFlight = false;
            if (permissionGeneration != gpsGeneration) return;
            if (hasLocationPermission()) activateGps();
            else { pendingActivation=false; DeviceStore.paused(this, true);showError("A localização precisa é obrigatória durante o turno. Autorize o acesso ao GPS para continuar trabalhando."); }
            return;
        }
        if (requestCode == NOTIFICATION_REQUEST) {
            gpsPermissionInFlight = false;
            if (permissionGeneration != gpsGeneration) return;
            if (getSystemService(NotificationManager.class).areNotificationsEnabled()) activateGps();
            else { pendingActivation=false; DeviceStore.paused(this, true);showError("Autorize os avisos nas configurações do aplicativo para manter o aviso permanente do GPS."); }
            return;
        }
        if (requestCode != LOCATION_PERMISSION_REQUEST) return;
        boolean granted = hasLocationPermission();
        clearPendingLocation(granted);
    }

    private void showGps() {
        if (DeviceStore.secret(this) == null) { showPair(); return; }
        boolean approximate = hasLocationPermission() && checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED;
        AlertDialog.Builder dialog = new AlertDialog.Builder(this).setTitle("Localização do turno")
            .setMessage("A localização precisa ficar ativa durante todo o turno, mesmo com a tela bloqueada ou outro app aberto. Registre a saída em Ponto e GPS para encerrar. Se o Android interromper o GPS, abra o app novamente e confira as configurações de bateria."+ (approximate ? "\n\nLocalização aproximada: nas permissões de Localização, ative Usar localização precisa para melhorar o GPS." : ""))
            .setPositiveButton("Ativar ou verificar GPS", (d, which) -> activateGps(true))
            .setNegativeButton("Fechar", null);
        dialog.setNeutralButton("Configurações", (d,w)->startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()))));
        dialog.show();
    }
    private void showPair() {
        new AlertDialog.Builder(this).setTitle("Localização automática")
            .setMessage("Entre na sua conta de entregador. Minha localização conecta este aparelho automaticamente, sem códigos. Para tentar novamente, toque em Ativar localização na página.")
            .setPositiveButton("Abrir minha conta", (dialog, which) -> web.loadUrl(HOME)).setNegativeButton("Fechar", null).show();
    }
    private void bindAutomatically(String code, boolean explicit) {
        final int generation = ++gpsGeneration;
        boolean activate = GpsHandoff.shouldActivate(DeviceStore.paused(this), explicit);
        bindingInFlight = true;
        gpsBinding.execute(() -> {
            try {
                byte[] random = new byte[32]; new SecureRandom().nextBytes(random);
                StringBuilder secret = new StringBuilder(); for (byte b : random) secret.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
                NativeApi.post(new JSONObject().put("action", "pair").put("code", code).put("secret", secret.toString()), null);
                runOnUiThread(() -> {
                    if (generation != gpsGeneration || isFinishing() || isDestroyed()) return;
                    try { stopService(new Intent(this, CourierTrackingService.class)); DeviceStore.save(this, secret.toString()); bindingInFlight=false; pendingActivation=activate; CourierMessagingService.register(this);if (activate) activateGps(); }
                    catch (Exception error) { bindingInFlight=false; showError("Não foi possível salvar a autorização do aparelho. Tente novamente."); }
                });
            } catch (Exception error) { runOnUiThread(() -> { if (generation == gpsGeneration) { bindingInFlight=false; showError("Não foi possível conectar a localização. Confira a internet e toque em Ativar localização na sua conta."); } }); }
        });
    }
    private void activateGps() { activateGps(false); }
    private void activateGps(boolean manual) {
        if (bindingInFlight) return;
        pendingActivation=true;
        if (gpsPermissionInFlight) { permissionGeneration=gpsGeneration; return; }
        if (DeviceStore.secret(this) == null) { pendingActivation=false;if(manual)showPair(); return; }
        if (cameraPermissionInFlight && (!hasLocationPermission() || (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED))) {
            deferredGpsGeneration = gpsGeneration; // Resume after Android closes the camera permission dialog.
            return;
        }
        if (pendingLocationCallback != null) { showError("Conclua primeiro a autorização de localização da página e depois ative o GPS do turno."); return; }
        if (!hasLocationPermission()) {
            if (!manual && DeviceStore.prompted(this,"location")) {pendingActivation=false;return;}
            DeviceStore.markPrompted(this,"location");
            permissionGeneration=gpsGeneration; gpsPermissionInFlight=true;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, NATIVE_LOCATION_REQUEST); return;
        }
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (!manual && DeviceStore.prompted(this,"notifications")) {pendingActivation=false;return;}
            DeviceStore.markPrompted(this,"notifications");
            permissionGeneration=gpsGeneration; gpsPermissionInFlight=true;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_REQUEST); return;
        }
        if (!CourierTrackingService.notificationsAllowed(this)) { if(manual) showNotice("Ative as notificações nas configurações do Android para manter o aviso permanente do GPS."); return; }
        if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED&&!DeviceStore.prompted(this,"approximate")){
            DeviceStore.markPrompted(this,"approximate");
            new AlertDialog.Builder(this).setTitle("Localização aproximada").setMessage("Para maior precisão, abra Configurações > Permissões > Localização e ative Usar localização precisa.").setPositiveButton("Configurações",(d,w)->startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())))).setNegativeButton("Fechar",null).show();
        }
        if(DeviceStore.consent(this)){pendingActivation=false;startGpsService();return;}
        if(resumeInFlight)return;
        resumeInFlight=true;
        final int generation = gpsGeneration;
        new Thread(() -> {
            try {
                NativeApi.post(new JSONObject().put("action", "resume"), DeviceStore.secret(this));
                runOnUiThread(() -> { resumeInFlight=false; if (!isFinishing() && generation == gpsGeneration) { pendingActivation=false;DeviceStore.paused(this, false);DeviceStore.consent(this, true); startGpsService(); } });
            } catch (Exception error) { runOnUiThread(() -> {resumeInFlight=false;if(generation==gpsGeneration&&manual)showNotice("Não foi possível ativar o GPS. Confira sua internet e tente novamente.");}); }
        }, "gps-activate").start();
    }
    private void showDeliveryNotifications() {
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            new AlertDialog.Builder(this).setTitle("Avisos de entregas").setMessage("Autorize os avisos para receber novas entregas com som e notificação na tela.")
                .setPositiveButton("Autorizar", (dialog, which) -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, DELIVERY_NOTIFICATION_REQUEST))
                .setNeutralButton("Configurações", (dialog, which) -> openNotificationSettings()).setNegativeButton("Agora não", null).show(); return;
        }
        CourierMessagingService.register(this);
        new AlertDialog.Builder(this).setTitle("Avisos de entregas")
            .setMessage(DeviceStore.secret(this) == null ? "Vincule este aparelho à sua conta pelo botão GPS para receber somente suas entregas. Depois autorize som e avisos na tela." : "Aparelho vinculado. Ative som, vibração e exibição na tela em Novas entregas. O modo silencioso e Não perturbe do celular podem bloquear os alertas.")
            .setPositiveButton("Testar som e aviso", (dialog, which) -> CourierMessagingService.show(this, "local-test", "Teste de aviso · Ultraconnect", "Os avisos das suas entregas aparecerão aqui."))
            .setNeutralButton("Configurações", (dialog, which) -> openNotificationSettings()).setNegativeButton("Fechar", null).show();
    }
    private void openNotificationSettings() {
        startActivity(new Intent(android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())
            .putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, CourierMessagingService.CHANNEL));
    }
    private void pauseGps() {
        String secret = DeviceStore.secret(this);
        if (secret == null) { showPair(); return; }
        new Thread(() -> {
            try {
                NativeApi.post(new JSONObject().put("action", "pause"), secret);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    gpsGeneration++; pendingActivation=false;
                    DeviceStore.paused(this, true);DeviceStore.consent(this, false);
                    stopService(new Intent(this, CourierTrackingService.class));
                });
            } catch (NativeApi.ShiftRequired error) {
                runOnUiThread(() -> showNotice(error.getMessage()));
            } catch (Exception error) {
                runOnUiThread(() -> showError("Não foi possível confirmar a desativação. O GPS continua ativo; tente novamente."));
            }
        }, "gps-shift-check").start();
    }
    private void showNotice(String message) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this).setTitle("Localização do turno").setMessage(message).setPositiveButton("Entendi", null).show();
    }
    private void startGpsService() {
        if (!resumed || bindingInFlight || CourierTrackingService.isRunning() || !DeviceStore.consent(this) || !hasLocationPermission() || !CourierTrackingService.notificationsAllowed(this)) return;
        try { startForegroundService(new Intent(this, CourierTrackingService.class)); }
        catch (RuntimeException error) { /* Keep explicit consent; retry only while the activity is resumed. */ }
    }

    private void showError(String message) {
        if (isFinishing() || showingError) return;
        showingError = true;
        new AlertDialog.Builder(this).setTitle("Ultraconnect").setMessage(message)
            .setPositiveButton("Tentar novamente", (dialog, which) -> web.loadUrl(HOME))
            .setNegativeButton("Fechar", null)
            .setOnDismissListener(dialog -> showingError = false).show();
    }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { resumed=false; gpsRecovery.removeCallbacks(gpsRecoveryTick); CookieManager.getInstance().flush(); web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); resumed=true; if (web != null) web.onResume(); CourierMessagingService.register(this); gpsRecovery.removeCallbacks(gpsRecoveryTick); gpsRecovery.post(gpsRecoveryTick); }
    @Override public void onBackPressed() {
        // Keep the authenticated PDV open: physical Back never traverses old login history.
        if (backNotice != null) backNotice.cancel();
        backNotice = android.widget.Toast.makeText(this, "Para desconectar, use Sair da conta.", android.widget.Toast.LENGTH_SHORT);
        backNotice.show();
    }
    @Override protected void onDestroy() {
        gpsGeneration++;gpsBinding.shutdownNow();
        if (backNotice != null) backNotice.cancel();
        gpsRecovery.removeCallbacksAndMessages(null);
        clearPendingLocation(false);
        finishCameraRequest(false);
        // The foreground GPS service is independent of the WebView lifecycle.
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
