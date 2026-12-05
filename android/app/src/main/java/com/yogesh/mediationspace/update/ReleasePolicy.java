package com.yogesh.mediationspace.update;

import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ReleasePolicy {
    private static final Pattern TAG = Pattern.compile("v([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)-([1-9][0-9]{0,9})");
    final String tag;
    final String version;
    final int build;

    private ReleasePolicy(String tag, String version, int build) {
        this.tag = tag;
        this.version = version;
        this.build = build;
    }

    static ReleasePolicy parse(String tag) {
        if (tag == null || tag.length() > 64) throw new IllegalArgumentException("Invalid release tag");
        Matcher match = TAG.matcher(tag);
        if (!match.matches()) throw new IllegalArgumentException("Invalid release tag");
        return new ReleasePolicy(tag, match.group(1), Integer.parseInt(match.group(2)));
    }

    String url() {
        return "https://github.com/YogeshTechHub/mediation-space/releases/download/" + tag + "/Meditation-Space.apk";
    }

    static boolean allowed(URL url) {
        return "https".equals(url.getProtocol()) && url.getUserInfo() == null && (url.getPort() == -1 || url.getPort() == 443)
                && ("github.com".equalsIgnoreCase(url.getHost()) || "release-assets.githubusercontent.com".equalsIgnoreCase(url.getHost())
                    || "objects.githubusercontent.com".equalsIgnoreCase(url.getHost()));
    }

    boolean accepts(String app, String candidate, long installedCode, long candidateCode, String name,
                    String[] installedSigners, String[] archiveSigners) {
        return app.equals(candidate) && candidateCode == build && candidateCode > installedCode && version.equals(name)
                && installedSigners.length > 0 && installedSigners.length == archiveSigners.length
                && new HashSet<>(Arrays.asList(installedSigners)).equals(new HashSet<>(Arrays.asList(archiveSigners)));
    }
}
