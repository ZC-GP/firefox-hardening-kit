/******************************************************************************
 * 兼容档覆盖项（仅 --compat 时追加到 user.js 之后）
 * 关掉 RFP 与 WebGL/WebAudio 等限制，换取站点兼容性。
 * 注意：此时时区、语言、UA、屏幕尺寸恢复为真实值，匿名性显著下降。
 ******************************************************************************/
user_pref("privacy.resistFingerprinting", false);
user_pref("privacy.spoof_english", 0);
user_pref("intl.accept_languages", "zh-CN, zh, en-US, en");
user_pref("privacy.resistFingerprinting.letterboxing", false);
user_pref("privacy.resistFingerprinting.pbmode", false);
user_pref("webgl.disabled", false);
user_pref("webgl.enable-webgl2", true);
user_pref("webgl.min_capability_mode", false);
user_pref("dom.webaudio.enabled", true);
user_pref("media.webspeech.synth.enabled", true);
user_pref("media.navigator.enabled", true);
user_pref("media.navigator.video.enabled", true);
user_pref("media.peerconnection.enabled", true);
user_pref("dom.enable_performance", true);
user_pref("dom.enable_resource_timing", true);
user_pref("dom.event.clipboardevents.enabled", true);
user_pref("accessibility.force_disabled", 0);
user_pref("dom.security.https_only_mode", false);
user_pref("browser.zoom.siteSpecific", true);
