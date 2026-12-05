package com.yogesh.mediationspace.update;

import static org.junit.Assert.*;
import java.net.URL;
import org.junit.Test;

public class ReleasePolicyTest {
    @Test public void buildsOnlyFixedReleaseAssetUrls() {
        assertEquals("https://github.com/YogeshTechHub/mediation-space/releases/download/v2.1.3-25/Meditation-Space.apk",
                ReleasePolicy.parse("v2.1.3-25").url());
        for (String bad : new String[]{null, "", "v2.1-0", "v2.1-2147483648", "v2.1-2/other", "v2.1-2?x", "https://host/", "v2.1-2\n"}) {
            assertThrows(IllegalArgumentException.class, () -> ReleasePolicy.parse(bad));
        }
    }

    @Test public void rejectsDifferentOrStalePackagesAndSignerSets() {
        ReleasePolicy release = ReleasePolicy.parse("v2.1-24");
        assertTrue(release.accepts("app", "app", 23, 24, "2.1", new String[]{"a", "b"}, new String[]{"b", "a"}));
        assertFalse(release.accepts("app", "other", 23, 24, "2.1", new String[]{"a"}, new String[]{"a"}));
        assertFalse(release.accepts("app", "app", 24, 24, "2.1", new String[]{"a"}, new String[]{"a"}));
        assertFalse(release.accepts("app", "app", 22, 23, "2.1", new String[]{"a"}, new String[]{"a"}));
        assertFalse(release.accepts("app", "app", 23, 24, "2.2", new String[]{"a"}, new String[]{"a"}));
        assertFalse(release.accepts("app", "app", 23, 24, "2.1", new String[]{"a"}, new String[]{"b"}));
        assertFalse(release.accepts("app", "app", 23, 24, "2.1", new String[]{"a", "b"}, new String[]{"a"}));
        assertFalse(release.accepts("app", "app", 23, 24, "2.1", new String[0], new String[0]));
    }

    @Test public void permitsOnlyHttpsGitHubAssetRedirects() throws Exception {
        assertTrue(ReleasePolicy.allowed(new URL("https://release-assets.githubusercontent.com/file")));
        for (String bad : new String[]{"http://github.com/file", "https://github.com.evil.org/file", "https://evil@github.com/file", "https://github.com:8443/file"}) {
            assertFalse(ReleasePolicy.allowed(new URL(bad)));
        }
    }
}
