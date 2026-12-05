package com.yogesh.mediationspace;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.yogesh.mediationspace.media.NativeAudioPlayerPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(com.yogesh.mediationspace.update.AppUpdatePlugin.class);
        registerPlugin(NativeAudioPlayerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
