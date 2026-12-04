using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;

namespace FitDesktop
{
    internal sealed class LoopbackHost : IDisposable
    {
        private const int ManifestResponseLimit = 8192;
        private readonly HttpListener listener;
        private readonly Dictionary<string, byte[]> files;
        private volatile bool disposed;

        internal LoopbackHost(int port)
        {
            if (port < 1 || port > 65535) throw new ArgumentOutOfRangeException("port");
            files = LoadFiles();
            listener = new HttpListener();
            listener.Prefixes.Add("http://localhost:" + port + "/Fit/");
            listener.Prefixes.Add("http://127.0.0.1:" + port + "/Fit/");
            try
            {
                listener.Start();
                BeginAccept();
            }
            catch
            {
                listener.Close();
                throw;
            }
        }

        internal static bool IsFitServing(string origin)
        {
            Uri uri;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out uri) ||
                !String.Equals(uri.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
                !IsLoopbackHost(uri.Host)) return false;

            // A Vite preview may bind only to IPv4 while .NET Framework resolves localhost to IPv6.
            if (String.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase))
            {
                var ipv4 = new UriBuilder(uri) { Host = "127.0.0.1" };
                if (MatchesFitManifest(ipv4.Uri)) return true;
            }
            return MatchesFitManifest(uri);
        }

        private static bool MatchesFitManifest(Uri origin)
        {
            try
            {
                Uri manifestUri = new Uri(origin, "/Fit/manifest.webmanifest");
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(manifestUri);
                request.Method = "GET";
                request.AllowAutoRedirect = false;
                request.Proxy = null;
                request.Timeout = 1200;
                request.ReadWriteTimeout = 1200;
                request.MaximumResponseHeadersLength = 8;
                request.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                {
                    if (response.StatusCode != HttpStatusCode.OK) return false;
                    if (response.ContentLength > ManifestResponseLimit) return false;
                    using (Stream stream = response.GetResponseStream())
                    {
                        if (stream == null) return false;
                        byte[] buffer = new byte[ManifestResponseLimit + 1];
                        int count = 0;
                        while (count < buffer.Length)
                        {
                            int read = stream.Read(buffer, count, buffer.Length - count);
                            if (read <= 0) break;
                            count += read;
                        }
                        if (count > ManifestResponseLimit) return false;
                        string body = Encoding.UTF8.GetString(buffer, 0, count);
                        var serializer = new JavaScriptSerializer { MaxJsonLength = ManifestResponseLimit, RecursionLimit = 12 };
                        var manifest = serializer.DeserializeObject(body) as Dictionary<string, object>;
                        return manifest != null && HasString(manifest, "name", "Fit") &&
                            HasString(manifest, "short_name", "Fit") && HasString(manifest, "display", "standalone") &&
                            HasString(manifest, "start_url", "./") && HasString(manifest, "scope", "./");
                    }
                }
            }
            catch (WebException) { return false; }
            catch (IOException) { return false; }
            catch (InvalidOperationException) { return false; }
            catch (ArgumentException) { return false; }
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            try { listener.Stop(); }
            catch (ObjectDisposedException) { }
            catch (HttpListenerException) { }
            try { listener.Close(); }
            catch (ObjectDisposedException) { }
        }

        private static Dictionary<string, byte[]> LoadFiles()
        {
            Dictionary<string, byte[]> result = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            Assembly assembly = typeof(LoopbackHost).Assembly;
            using (Stream resource = assembly.GetManifestResourceStream("FitDesktop.Web.zip"))
            {
                if (resource == null) throw new InvalidOperationException("Embedded Fit web payload was not found.");
                using (ZipArchive archive = new ZipArchive(resource, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string name = entry.FullName.Replace('\\', '/');
                        if (String.IsNullOrEmpty(name) || name.EndsWith("/", StringComparison.Ordinal) ||
                            name.StartsWith("/", StringComparison.Ordinal) || name.IndexOf(':') >= 0 ||
                            name.IndexOf("..", StringComparison.Ordinal) >= 0 || name.IndexOf('%') >= 0)
                            continue;
                        using (Stream input = entry.Open())
                        using (MemoryStream output = new MemoryStream())
                        {
                            input.CopyTo(output);
                            if (!result.ContainsKey(name)) result.Add(name, output.ToArray());
                        }
                    }
                }
            }
            if (!result.ContainsKey("index.html") || !result.ContainsKey("manifest.webmanifest") || !result.ContainsKey("sw.js"))
                throw new InvalidOperationException("Embedded Fit web payload is incomplete.");
            return result;
        }

        private void BeginAccept()
        {
            if (disposed) return;
            try { listener.BeginGetContext(Accepted, null); }
            catch (ObjectDisposedException) { }
            catch (HttpListenerException) { }
            catch (InvalidOperationException) { }
        }

        private void Accepted(IAsyncResult result)
        {
            HttpListenerContext context = null;
            try
            {
                context = listener.EndGetContext(result);
                BeginAccept();
                Handle(context);
            }
            catch (ObjectDisposedException) { CloseQuietly(context); }
            catch (HttpListenerException) { CloseQuietly(context); }
            catch (InvalidOperationException) { CloseQuietly(context); }
            catch (IOException) { CloseQuietly(context); }
        }

        private void Handle(HttpListenerContext context)
        {
            HttpListenerResponse response = context.Response;
            try
            {
                if (!IsLoopback(context.Request.RemoteEndPoint) || !IsLoopback(context.Request.LocalEndPoint))
                {
                    response.StatusCode = (int)HttpStatusCode.NotFound;
                    return;
                }

                string method = context.Request.HttpMethod;
                if (!String.Equals(method, "GET", StringComparison.OrdinalIgnoreCase) &&
                    !String.Equals(method, "HEAD", StringComparison.OrdinalIgnoreCase))
                {
                    response.StatusCode = (int)HttpStatusCode.MethodNotAllowed;
                    response.AddHeader("Allow", "GET, HEAD");
                    return;
                }

                string path = context.Request.Url.AbsolutePath;
                if (path == "/Fit/__fit_desktop")
                {
                    WriteResponse(context, Encoding.ASCII.GetBytes("FitDesktop-1"), "text/plain; charset=utf-8", true);
                    return;
                }
                if (path == "/Fit/") path = "/Fit/index.html";
                if (!IsSafePath(path) || !path.StartsWith("/Fit/", StringComparison.Ordinal))
                {
                    response.StatusCode = (int)HttpStatusCode.NotFound;
                    return;
                }

                string key = path.Substring("/Fit/".Length);
                byte[] content;
                if (!files.TryGetValue(key, out content))
                {
                    response.StatusCode = (int)HttpStatusCode.NotFound;
                    return;
                }
                WriteResponse(context, content, ContentType(key), key == "index.html" || key == "sw.js", key.StartsWith("assets/", StringComparison.Ordinal));
            }
            catch (HttpListenerException) { }
            catch (IOException) { }
            catch (InvalidOperationException) { }
            finally { CloseQuietly(context); }
        }

        private static void WriteResponse(HttpListenerContext context, byte[] content, string contentType, bool noStore, bool immutableAssets = false)
        {
            HttpListenerResponse response = context.Response;
            response.StatusCode = (int)HttpStatusCode.OK;
            response.ContentType = contentType;
            response.ContentLength64 = content.Length;
            response.Headers["X-Content-Type-Options"] = "nosniff";
            response.Headers[HttpResponseHeader.CacheControl] = noStore ? "no-store" : immutableAssets ? "public, max-age=31536000, immutable" : "public, max-age=3600";
            if (!String.Equals(context.Request.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase))
                response.OutputStream.Write(content, 0, content.Length);
        }

        private static string ContentType(string key)
        {
            if (key == "index.html") return "text/html; charset=utf-8";
            if (key == "manifest.webmanifest") return "application/manifest+json; charset=utf-8";
            if (key == "sw.js" || key.EndsWith(".js", StringComparison.OrdinalIgnoreCase)) return "application/javascript; charset=utf-8";
            if (key.EndsWith(".css", StringComparison.OrdinalIgnoreCase)) return "text/css; charset=utf-8";
            if (key.EndsWith(".png", StringComparison.OrdinalIgnoreCase)) return "image/png";
            if (key.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)) return "image/svg+xml";
            if (key.EndsWith(".woff2", StringComparison.OrdinalIgnoreCase)) return "font/woff2";
            if (key.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) return "text/html; charset=utf-8";
            return "application/octet-stream";
        }

        private static bool IsSafePath(string path)
        {
            if (String.IsNullOrEmpty(path) || path.IndexOf('%') >= 0 || path.IndexOf('\\') >= 0 || path.IndexOf("//", StringComparison.Ordinal) >= 0)
                return false;
            string[] segments = path.Split('/');
            foreach (string segment in segments)
            {
                if (segment == "." || segment == "..") return false;
                for (int i = 0; i < segment.Length; i++)
                {
                    char c = segment[i];
                    if (!(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z') &&
                        !(c >= '0' && c <= '9') && c != '.' && c != '_' && c != '-') return false;
                }
            }
            return true;
        }

        private static bool HasString(Dictionary<string, object> manifest, string property, string value)
        {
            object found;
            return manifest.TryGetValue(property, out found) && String.Equals(found as string, value, StringComparison.Ordinal);
        }

        private static bool IsLoopbackHost(string host)
        {
            if (String.Equals(host, "localhost", StringComparison.OrdinalIgnoreCase)) return true;
            IPAddress address;
            return IPAddress.TryParse(host, out address) && IsLoopback(address);
        }

        private static bool IsLoopback(IPEndPoint endpoint)
        {
            return endpoint != null && IsLoopback(endpoint.Address);
        }

        private static bool IsLoopback(IPAddress address)
        {
            if (address == null) return false;
            if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
            return IPAddress.IsLoopback(address);
        }

        private static void CloseQuietly(HttpListenerContext context)
        {
            if (context == null) return;
            try { context.Response.Close(); }
            catch (Exception) { }
        }
    }
}
