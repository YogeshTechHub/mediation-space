package com.yogesh.mediationspace.update;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileOutputStream;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class UpdateStoreTest {
    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, new LinkedBlockingQueue<>());
    private final CountDownLatch releaseWorker = new CountDownLatch(1);
    private File directory;
    private UpdateStore store;

    @Before public void setUp() {
        directory = new File(context.getCacheDir(), "update-test-" + UUID.randomUUID());
        assertTrue(directory.mkdir());
        // Keep downloads queued: these state-machine tests never contact an external server.
        executor.submit(() -> { try { releaseWorker.await(); } catch (InterruptedException stop) { Thread.currentThread().interrupt(); } });
        store = new UpdateStore(context, directory, executor);
    }
    @After public void cleanUp() {
        store.cancel();
        executor.shutdownNow();
        releaseWorker.countDown();
        File[] entries = directory.listFiles();
        if (entries != null) for (File entry : entries) entry.delete();
        directory.delete();
    }

    @Test public void duplicateCallsShareOneDownloadAndCancelResetsTheSnapshot() throws Exception {
        JSObject initial = store.start("v2.1-24");
        assertEquals("downloading", initial.getString("status"));
        assertEquals("v2.1-24", initial.getString("tag"));
        assertEquals(0, initial.getLong("downloadedBytes"));
        assertTrue(initial.has("totalBytes") && initial.isNull("totalBytes"));
        assertTrue(initial.has("error") && initial.isNull("error"));
        store.start("v2.1-24");
        assertEquals(2, executor.getTaskCount()); // one gate task and one download
        assertEquals("v2.1-24", store.start("../../untrusted").getString("tag"));
        JSObject cancelled = store.cancel();
        assertEquals("idle", cancelled.getString("status"));
        assertTrue(cancelled.has("tag") && cancelled.isNull("tag"));
        assertNull(store.verifiedForInstall());
        assertEquals("failed", store.start(null).getString("status"));
    }

    @Test public void coldStartRemovesPartialAndCorruptApksWithoutNetworkAccess() throws Exception {
        File partial = new File(directory, "v2.1-24_a.part.apk");
        File corrupt = new File(directory, "v2.1-24_b.apk");
        assertTrue(partial.createNewFile());
        try (FileOutputStream out = new FileOutputStream(corrupt)) { out.write(42); }
        UpdateStore recovered = new UpdateStore(context, directory, executor);
        assertEquals("idle", recovered.state().getString("status"));
        assertNull(recovered.verifiedForInstall());
        assertFalse(partial.exists());
        assertFalse(corrupt.exists());
        assertEquals(1, executor.getTaskCount());
    }
}
