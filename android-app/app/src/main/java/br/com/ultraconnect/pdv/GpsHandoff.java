package br.com.ultraconnect.pdv;

import java.net.URI;

final class GpsHandoff {
    static String fragment(String url) {
        try {
            URI uri = new URI(url);
            String host = uri.getHost();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || (uri.getPort() != -1 && uri.getPort() != 443)
                || uri.getUserInfo() != null || !("ultraconnectbrasa.com.br".equalsIgnoreCase(host)
                || "www.ultraconnectbrasa.com.br".equalsIgnoreCase(host) || "ultrabrasa.lovable.app".equalsIgnoreCase(host))
                || !"/android-login".equals(uri.getPath()) || uri.getQuery() != null) return null;
            String fragment = uri.getRawFragment();
            return fragment != null && (fragment.matches("courier-device=[a-f0-9]{32}&activate=[01]")
                || "courier-gps=pause".equals(fragment) || "courier-gps=stop".equals(fragment)) ? fragment : null;
        } catch (Exception error) { return null; }
    }
    static boolean shouldActivate(boolean paused, boolean explicit) { return explicit || !paused; }
}