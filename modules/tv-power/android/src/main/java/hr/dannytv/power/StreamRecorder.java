package hr.dannytv.power;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Sprema prijenos u .ts datoteku. Podržava izravni TS i nekriptirani HLS. Nema Android ovisnosti, pa se može testirati na računalu. */
public class StreamRecorder {
  private static final long MIN_FREE = 500L * 1024 * 1024;
  private static final int MAX_FAILS = 6;

  private final String url;
  private final Map<String, String> headers;
  private final File file;
  private final long endAt;
  private volatile boolean stopped;
  private volatile HttpURLConnection current;
  private long lastSegment = -1;
  private String mediaUrl;

  public StreamRecorder(String url, Map<String, String> headers, File file, long endAt) {
    this.url = url;
    this.headers = headers;
    this.file = file;
    this.endAt = endAt;
  }

  public void stop() {
    stopped = true;
    HttpURLConnection c = current;
    if (c != null) new Thread(c::disconnect).start();
  }

  private boolean active() {
    return !stopped && System.currentTimeMillis() < endAt;
  }

  /** Vraća null ako je snimka u redu, inače razlog prekida. */
  public String run() {
    int fails = 0;
    String error = null;
    try (OutputStream out = new FileOutputStream(file, true)) {
      space();
      while (active() && fails < MAX_FAILS) {
        long before = file.length();
        boolean known = mediaUrl != null;
        try {
          if (mediaUrl != null) playlist(mediaUrl, out); else open(out);
          error = null;
        } catch (Unsupported e) {
          return e.getMessage();
        } catch (IOException e) {
          error = "Veza je prekinuta";
        }
        out.flush();
        if (!known && mediaUrl != null) continue; // HLS prepoznat, odmah na segmente
        fails = file.length() > before ? 0 : fails + 1;
        if (active()) pause(Math.min(1000L * (fails + 1), 5000));
      }
    } catch (Unsupported e) {
      return e.getMessage();
    } catch (IOException e) {
      return "Ne mogu pisati na disk";
    }
    if (file.length() == 0) return "Prijenos nije poslao podatke";
    return fails >= MAX_FAILS ? (error != null ? error : "Prijenos je stao") : null;
  }

  private void open(OutputStream out) throws IOException {
    HttpURLConnection c = connect(url);
    try (InputStream in = c.getInputStream()) {
      byte[] buf = new byte[64 * 1024];
      int n = in.read(buf);
      if (n <= 0) return;
      if (n >= 7 && new String(buf, 0, 7, StandardCharsets.US_ASCII).equals("#EXTM3U")) {
        mediaUrl = c.getURL().toString();
        c.disconnect();
        return;
      }
      if (buf[0] != 0x47) throw new Unsupported("Ovaj format prijenosa se ne može snimati");
      long check = 0;
      do {
        out.write(buf, 0, n);
        check += n;
        if (check > 32L * 1024 * 1024) { check = 0; space(); }
      } while (active() && (n = in.read(buf)) > 0);
    } finally {
      c.disconnect();
      current = null;
    }
  }

  private void playlist(String address, OutputStream out) throws IOException {
    while (active()) {
      HttpURLConnection c = connect(address);
      List<String> lines = new ArrayList<>();
      try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
        for (String l; (l = r.readLine()) != null; ) if (!l.trim().isEmpty()) lines.add(l.trim());
      }
      URL base = c.getURL();
      String best = null;
      long bestRate = -1;
      long seq = 0;
      double target = 4;
      List<String> segments = new ArrayList<>();
      boolean ended = false;
      for (int i = 0; i < lines.size(); i++) {
        String l = lines.get(i);
        if (l.startsWith("#EXT-X-STREAM-INF") && i + 1 < lines.size()) {
          long rate = number(l.replaceAll(".*[:,]BANDWIDTH=(\\d+).*", "$1"));
          if (rate > bestRate) { bestRate = rate; best = lines.get(i + 1); }
          i++;
        } else if (l.startsWith("#EXT-X-MEDIA-SEQUENCE:")) seq = number(l.substring(22).trim());
        else if (l.startsWith("#EXT-X-TARGETDURATION:")) target = Math.max(1, number(l.substring(22).trim()));
        else if (l.startsWith("#EXT-X-KEY") && !l.contains("METHOD=NONE")) throw new Unsupported("Prijenos je zaštićen i ne može se snimati");
        else if (l.startsWith("#EXT-X-MAP")) throw new Unsupported("Ovaj format prijenosa se ne može snimati");
        else if (l.startsWith("#EXT-X-ENDLIST")) ended = true;
        else if (!l.startsWith("#")) segments.add(l);
      }
      if (best != null) { mediaUrl = address = new URL(base, best).toString(); continue; }
      if (lastSegment > seq + segments.size()) lastSegment = -1; // server je krenuo brojiti ispočetka
      for (int i = 0; i < segments.size() && active(); i++) {
        long no = seq + i;
        if (no <= lastSegment) continue;
        HttpURLConnection s = connect(new URL(base, segments.get(i)).toString());
        try (InputStream in = s.getInputStream()) {
          byte[] buf = new byte[64 * 1024];
          for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        }
        lastSegment = no;
      }
      space();
      if (ended) { stopped = true; return; }
      pause((long) (target * 500));
    }
  }

  private HttpURLConnection connect(String address) throws IOException {
    for (int i = 0; i < 8; i++) {
      HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
      current = c;
      c.setConnectTimeout(15000);
      c.setReadTimeout(20000);
      c.setInstanceFollowRedirects(false); // sami pratimo preusmjeravanje jer Java ne prelazi s http na https
      for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
      int code = c.getResponseCode();
      if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
        address = new URL(c.getURL(), c.getHeaderField("Location")).toString();
        c.disconnect();
        continue;
      }
      if (code >= 400) { c.disconnect(); throw new IOException("HTTP " + code); }
      return c;
    }
    throw new IOException("Previše preusmjeravanja");
  }

  private void space() throws Unsupported {
    if (file.getAbsoluteFile().getParentFile().getUsableSpace() < MIN_FREE) throw new Unsupported("Nema više mjesta na TV-u");
  }

  private void pause(long ms) {
    long until = Math.min(System.currentTimeMillis() + ms, endAt);
    while (!stopped && System.currentTimeMillis() < until) {
      try { Thread.sleep(100); } catch (InterruptedException e) { stopped = true; }
    }
  }

  private static long number(String s) {
    try { return Long.parseLong(s); } catch (NumberFormatException e) { return 0; }
  }

  private static final class Unsupported extends IOException {
    Unsupported(String m) { super(m); }
  }
}
