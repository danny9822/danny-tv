package hr.dannytv.power

import android.content.Context
import android.view.KeyEvent
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityHandler

/** Dugi pritisak tipke Natrag: React Native ga ne javlja, pa ga hvatamo ovdje. */
class TvPowerPackage : Package {
  override fun createReactActivityHandlers(activityContext: Context?): List<ReactActivityHandler> =
    listOf(object : ReactActivityHandler {
      override fun onKeyLongPress(keyCode: Int, event: KeyEvent?): Boolean =
        keyCode == KeyEvent.KEYCODE_BACK && TvPowerModule.emitLongBack()
    })
}
