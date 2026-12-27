package hr.dannytv.power;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

/**
 * Pauza TV programa: dok je pauzirano, prijenos se sprema na disk, a player ga zatim čita s ove male adrese
 * na samom TV-u, od trenutka pauze. Spremanje teče dalje dok se gleda s kašnjenjem. Nema Android ovisnosti.
 */
public class Timeshift {
  private static final long MAX = 4 * 60 * 60 * 1000L;

  private final File file;
  private final StreamRecorder recorder;
  private final ServerSocket socket;
  private final String path = "/" + UUID.randomUUID() + ".ts";
  private volatile boolean done;
  private volatile boolean closed;
  private volatile String error = "";

  public Timeshift(String url, Map<String, String> headers, File dir) throws IOException {
    clean(dir);
    dir.mkdirs();
    file = new File(dir, UUID.randomUUID() + ".ts");
    recorder = new StreamRecorder(url, headers, file, System.currentTimeMillis() + MAX);
    socket = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
    run("timeshift-record", () -> {
      String e = recorder.run();
      if (e != null) error = e;
      done = true;
      if (closed) file.delete();
    });
    run("timeshift-server", () -> {
      while (!closed) {
        try {
          Socket s = socket.accept();
          run("timeshift-client", () -> {
            try { serve(s); } catch (IOException ignored) { } finally {
              try { s.close(); } catch (IOException ignored) { }
            }
          });
        } catch (IOException ignored) { }
      }
    });
  }

  private static void run(String name, Runnable r) {
    Thread t = new Thread(r, name);
    t.setDaemon(true);
    t.start();
  }

  public static void clean(File dir) {
    File[] old = dir.listFiles();
    if (old != null) for (File f : old) f.delete();
  }

  public String url() { return "http://127.0.0.1:" + socket.getLocalPort() + path; }
  public long size() { return file.length(); }
  public String error() { return error; }

  public void stop() {
    closed = true;
    recorder.stop();
    try { socket.close(); } catch (IOException ignored) { }
    file.delete();
  }

  private void serve(Socket s) throws IOException {
    s.setSoTimeout(10000);
    InputStream in = new BufferedInputStream(s.getInputStream());
    StringBuilder head = new StringBuilder();
    for (int c; (c = in.read()) != -1; ) {
      head.append((char) c);
      if (head.length() > 16384) return;
      if (head.length() > 3 && head.substring(head.length() - 4).equals("\r\n\r\n")) break;
    }
    OutputStream out = s.getOutputStream();
    String[] first = head.toString().split(" ");
    if (first.length < 2 || !first[1].equals(path)) {
      out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
      return;
    }
    out.write("HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\nAccept-Ranges: none\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
    if (first[0].equals("HEAD")) return;
    for (int i = 0; i < 100 && !file.exists() && !closed; i++) sleep();
    byte[] buf = new byte[64 * 1024];
    try (RandomAccessFile f = new RandomAccessFile(file, "r")) {
      while (!closed) {
        boolean last = done; // prije čitanja, da se ne izgubi zadnji dio
        int n = f.read(buf);
        if (n > 0) out.write(buf, 0, n);
        else if (last) return;
        else sleep();
      }
    }
  }

  private static void sleep() throws IOException {
    try { Thread.sleep(100); } catch (InterruptedException e) { throw new IOException(e); }
  }
}
