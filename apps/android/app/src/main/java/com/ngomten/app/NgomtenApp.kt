package com.ngomten.app

import android.app.Application
import com.ngomten.app.data.AppSettings
import com.ngomten.app.data.PersistentCookieJar
import com.ngomten.app.data.ServerStore
import com.ngomten.app.data.Session
import com.ngomten.app.download.Downloads
import com.ngomten.app.notify.RenderAlerts

/** Holds the app-wide objects (no DI framework yet; small enough to wire by hand). */
class NgomtenApp : Application() {
    lateinit var session: Session
        private set
    lateinit var settings: AppSettings
        private set

    override fun onCreate() {
        super.onCreate()
        session = Session(ServerStore(this), PersistentCookieJar(this))
        settings = AppSettings(this)
        Downloads.createChannel(this)
        RenderAlerts.createChannel(this)
    }
}
