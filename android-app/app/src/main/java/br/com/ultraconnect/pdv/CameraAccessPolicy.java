package br.com.ultraconnect.pdv;

import java.net.URI;
import java.util.Locale;

/** Only video capture on the top-level, HTTPS Ultraconnect origin; never microphone or file permissions. */
final class CameraAccessPolicy {
    private CameraAccessPolicy() {}

    private static String trustedHost(String url) {
        if (url == null) return null;
        try {
            URI uri = URI.create(url);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getRawUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != 443) || uri.getHost() == null) return null;
            String host = uri.getHost().toLowerCase(Locale.ROOT);
            return switch (host) {
                case "ultraconnectbrasa.com.br", "www.ultraconnectbrasa.com.br", "ultrabrasa.lovable.app" -> host;
                default -> null;
            };
        } catch (IllegalArgumentException error) { return null; }
    }

    static boolean allows(String origin, String topLevelUrl, String[] resources, String videoResource) {
        String host = trustedHost(origin);
        return host != null && host.equals(trustedHost(topLevelUrl))
            && videoResource != null && resources != null && resources.length == 1
            && videoResource.equals(resources[0]);
    }
}
