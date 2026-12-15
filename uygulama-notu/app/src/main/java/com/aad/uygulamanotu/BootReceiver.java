package com.aad.uygulamanotu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Telefon yeniden baslayinca ya da uygulama guncellenince izlemeyi yeniden baslatir. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        WatchService.sync(c);
    }
}
