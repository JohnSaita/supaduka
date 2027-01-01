package com.supaduka.app;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.*;

/** Lets the app that the person picks (WhatsApp, email) read the one receipt being shared, and the camera write the one photo being taken. */
public class Receipts extends ContentProvider {
  static File dir(Context c) { return new File(c.getCacheDir(), "receipts"); }
  private File file(Uri u) { return new File(dir(getContext()), new File(String.valueOf(u.getLastPathSegment())).getName()); }
  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return file(u).getName().endsWith(".jpg") ? "image/jpeg" : "application/pdf"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { 
    boolean camera = file(u).getName().equals("camera.jpg") && mode.contains("w");   // only the photo can be written
    return ParcelFileDescriptor.open(file(u), camera ? ParcelFileDescriptor.parseMode(mode.equals("w") ? "rwt" : mode) : ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri u, String[] cols, String w, String[] a, String o) {
    if (cols == null) cols = new String[] { "_display_name", "_size" };
    MatrixCursor c = new MatrixCursor(cols); Object[] r = new Object[cols.length]; File f = file(u);
    for (int i = 0; i < cols.length; i++) r[i] = cols[i].equals("_display_name") ? f.getName() : cols[i].equals("_size") ? (Object) f.length() : null;
    c.addRow(r); return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String w, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String w, String[] a) { return 0; }
}
