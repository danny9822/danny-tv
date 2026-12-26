package hr.dannytv.power;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Mala web stranica na kućnoj mreži za unos s mobitela ili laptopa. Radi samo dok je na TV-u otvoren taj ekran,
 * a svaki zahtjev mora imati kod koji piše na TV-u. Nema Android ovisnosti, pa se može testirati na računalu.
 */
public class RemoteServer {
  private static final int MAX_BODY = 8 * 1024 * 1024;
  private static final int MAX_WRONG = 10;

  private final String key;
  private final String page;
  private final ServerSocket socket;
  private final ConcurrentLinkedQueue<String> inbox = new ConcurrentLinkedQueue<>();
  private final Map<String, String> replies = new ConcurrentHashMap<>();
  private final AtomicInteger wrong = new AtomicInteger();
  private final AtomicInteger ids = new AtomicInteger();
  private final AtomicInteger open = new AtomicInteger();

  public RemoteServer(int port, String key, String page) throws IOException {
    this.key = key;
    this.page = page;
    ServerSocket s;
    try {
      s = new ServerSocket(port);
    } catch (IOException busy) {
      s = new ServerSocket(0);
    }
    socket = s;
    Thread t = new Thread(this::loop, "remote-server");
    t.setDaemon(true);
    t.start();
  }

  public int port() { return socket.getLocalPort(); }

  public void stop() {
    try { socket.close(); } catch (IOException ignored) { }
  }

  /** Poruke pristigle s druge naprave: "id\nJSON" */
  public List<String> take() {
    List<String> out = new ArrayList<>();
    for (String m; (m = inbox.poll()) != null; ) out.add(m);
    return out;
  }

  public void reply(String id, String json) { replies.put(id, json); }

  public boolean blocked() { return wrong.get() >= MAX_WRONG; }

  public static List<String> addresses() {
    List<String> out = new ArrayList<>();
    try {
      for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        if (!n.isUp() || n.isLoopback()) continue;
        for (InetAddress a : Collections.list(n.getInetAddresses())) {
          if (a instanceof Inet4Address && a.isSiteLocalAddress()) out.add(a.getHostAddress());
        }
      }
    } catch (IOException ignored) { }
    return out;
  }

  private void loop() {
    while (!socket.isClosed()) {
      try {
        Socket s = socket.accept();
        if (open.get() >= 16) { s.close(); continue; }
        open.incrementAndGet();
        Thread t = new Thread(() -> {
          try { handle(s); } catch (IOException ignored) { } finally {
            open.decrementAndGet();
            try { s.close(); } catch (IOException ignored) { }
          }
        });
        t.setDaemon(true);
        t.start();
      } catch (IOException ignored) { }
    }
  }

  private static String line(InputStream in) throws IOException {
    ByteArrayOutputStream b = new ByteArrayOutputStream();
    for (int c; (c = in.read()) != -1 && c != '\n'; ) {
      if (c != '\r') b.write(c);
      if (b.size() > 8192) throw new IOException("predugo");
    }
    return b.toString("UTF-8");
  }

  private void handle(Socket s) throws IOException {
    s.setSoTimeout(15000);
    InputStream in = new BufferedInputStream(s.getInputStream());
    OutputStream out = s.getOutputStream();
    String[] first = line(in).split(" ");
    if (first.length < 2) return;
    Map<String, String> h = new HashMap<>();
    for (String l; !(l = line(in)).isEmpty(); ) {
      int i = l.indexOf(':');
      if (i > 0) h.put(l.substring(0, i).trim().toLowerCase(), l.substring(i + 1).trim());
      if (h.size() > 100) return;
    }
    String path = first[1].split("\\?")[0];
    if (first[0].equals("GET") && path.equals("/")) {
      send(out, 200, "text/html; charset=utf-8", page);
      return;
    }
    if (blocked()) { send(out, 429, "application/json", "{\"error\":\"Previše krivih kodova. Na TV-u ponovno otvori ovaj ekran.\"}"); return; }
    if (!key.equals(h.get("x-key"))) {
      wrong.incrementAndGet();
      send(out, 403, "application/json", "{\"error\":\"Krivi kod\"}");
      return;
    }
    wrong.set(0);
    if (first[0].equals("GET") && path.equals("/ok")) { send(out, 200, "application/json", "{}"); return; }
    if (first[0].equals("POST") && path.equals("/send")) {
      int n;
      try { n = Integer.parseInt(h.getOrDefault("content-length", "0")); } catch (NumberFormatException e) { return; }
      if (n <= 0 || n > MAX_BODY) { send(out, 413, "application/json", "{\"error\":\"Prevelika datoteka\"}"); return; }
      byte[] body = new byte[n];
      for (int got = 0; got < n; ) {
        int r = in.read(body, got, n - got);
        if (r < 0) return;
        got += r;
      }
      String id = String.valueOf(ids.incrementAndGet());
      inbox.add(id + "\n" + new String(body, StandardCharsets.UTF_8));
      // čekamo da aplikacija obradi unos (npr. provjeri prijavu na listu)
      long until = System.currentTimeMillis() + 90000;
      while (System.currentTimeMillis() < until && !socket.isClosed()) {
        String r = replies.remove(id);
        if (r != null) { send(out, 200, "application/json; charset=utf-8", r); return; }
        try { Thread.sleep(100); } catch (InterruptedException e) { return; }
      }
      send(out, 504, "application/json", "{\"error\":\"TV ne odgovara\"}");
      return;
    }
    send(out, 404, "text/plain", "");
  }

  private static void send(OutputStream out, int code, String type, String text) throws IOException {
    byte[] b = text.getBytes(StandardCharsets.UTF_8);
    out.write(("HTTP/1.1 " + code + " OK\r\nContent-Type: " + type + "\r\nContent-Length: " + b.length
      + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
    out.write(b);
    out.flush();
  }
}
