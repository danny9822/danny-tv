export const TRAILER_ORIGIN = 'https://hr.dannytv.app';
/** YouTube službeni player; javlja aplikaciji kad slika stvarno krene ili ako video ne radi. */
export const trailerHtml = (id: string, muted: boolean, controls: boolean) => `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style></head><body><div id="p"></div>
<script>
var cur=${JSON.stringify(id)},p,ok=false;
function say(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(m+' '+cur)}
window.show=function(v){cur=v;if(!ok)return;if(v)p.loadVideoById(v);else p.stopVideo()};
function onYouTubeIframeAPIReady(){p=new YT.Player('p',{videoId:${JSON.stringify(id)},playerVars:{autoplay:1,mute:${muted ? 1 : 0},controls:${controls ? 1 : 0},playsinline:1,rel:0,iv_load_policy:3,origin:'${TRAILER_ORIGIN}'},
events:{onReady:function(e){ok=true;if(cur!==${JSON.stringify(id)}){window.show(cur);return}${muted ? 'e.target.mute();' : 'e.target.unMute();e.target.setVolume(100);'}e.target.playVideo()},onError:function(){say('error')},onStateChange:function(e){if(e.data===1&&cur)say('playing');if(e.data===0&&cur)say('end')}}})}
</script><script src="https://www.youtube.com/iframe_api" onerror="say('error')"></script></body></html>`;
