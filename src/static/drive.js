// Reads and writes projects in the user's Google Drive, in a folder named
// Gridstow. The app asks only for access to files it made itself, and the
// access token stays in memory, so closing the page signs out.

// Load Google Identity Services only on an explicit connection request.
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
export const configured = !!clientId;
const scope = "https://www.googleapis.com/auth/drive.file";
const folderType = "application/vnd.google-apps.folder";
let token, expires, folder;

export function disconnect() {
  token = folder = undefined;
}

export async function connect() {
  if (!window.google?.accounts?.oauth2) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = resolve;
      script.onerror = () =>
        reject(Error("Could not load Google sign-in. Check your connection."));
      document.head.append(script);
    });
  }
  const auth = google.accounts.oauth2;
  await new Promise((resolve, reject) => {
    const fail = () =>
      reject(
        Error(
          "Drive connection canceled or unavailable. Allow pop-ups and try again.",
        ),
      );
    auth
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        error_callback: fail,
        callback: (r) => {
          if (!r.access_token || !auth.hasGrantedAllScopes(r, scope))
            return fail();
          token = r.access_token;
          expires = Date.now() + r.expires_in * 1000;
          resolve();
        },
      })
      .requestAccessToken({ prompt: "select_account" });
  });
  try {
    const folders = await list(
      `'root' in parents and name='Gridstow' and mimeType='${folderType}'`,
    );
    folder =
      folders[0]?.id ??
      (
        await request("", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Gridstow", mimeType: folderType }),
        })
      ).id;
  } catch (e) {
    disconnect();
    throw e;
  }
}

export function connected() {
  return !!folder;
}
// Every call to Drive goes through here, so errors get a message the user can
// act on.
async function request(path, options = {}, upload = false) {
  if (!token || Date.now() >= expires) {
    disconnect();
    throw Error("Reconnect Google Drive to continue.");
  }
  const res = await fetch(
    "https://www.googleapis.com" +
      (upload ? "/upload" : "") +
      "/drive/v3/files" +
      path,
    {
      ...options,
      headers: { ...options.headers, Authorization: "Bearer " + token },
    },
  );
  if (res.status === 401) {
    disconnect();
    throw Error("Drive session expired. Reconnect to continue.");
  }
  if (!res.ok)
    throw Error(
      "Google Drive request failed (" +
        res.status +
        "). Check access and try again.",
    );
  return res.json();
}
async function list(q) {
  const files = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: q + " and trashed=false",
      fields: "nextPageToken,files(id,name,modifiedTime,version,size)",
      orderBy: "modifiedTime desc",
      pageSize: 100,
    });
    if (pageToken) params.set("pageToken", pageToken);
    const result = await request("?" + params);
    files.push(...result.files);
    pageToken = result.nextPageToken;
  } while (pageToken);
  return files;
}
const files = () => list(`'${folder}' in parents`);
export async function driveFiles(extension = ".gridstow") {
  return (await files()).filter((f) => f.name.endsWith(extension));
}
export function download(file) {
  return request("/" + encodeURIComponent(file.id) + "?alt=media");
}
// Make sure the file is still the version this page last saw, so a change from
// another device isn't overwritten.
async function checkVersion(link) {
  const current = (await files()).find((f) => f.id === link.id);
  if (!link.version || current?.version !== link.version)
    throw Error(
      "Drive file changed or moved. Refresh before opening it again.",
    );
}

export async function trash(link) {
  await checkVersion(link);
  await request("/" + encodeURIComponent(link.id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
}

export async function upload(project, link, extension = ".gridstow") {
  const update = !!link;
  if (update) await checkVersion(link);
  const boundary = crypto.randomUUID();
  const metadata = { name: project.name + extension };
  if (!update) metadata.parents = [folder];
  const body =
    [metadata, project]
      .map(
        (value) =>
          "--" +
          boundary +
          "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
          JSON.stringify(value) +
          "\r\n",
      )
      .join("") +
    "--" +
    boundary +
    "--\r\n";
  const { id, version } = await request(
    (update ? "/" + encodeURIComponent(link.id) : "") +
      "?uploadType=multipart&fields=id,version",
    {
      method: update ? "PATCH" : "POST",
      headers: { "Content-Type": "multipart/related; boundary=" + boundary },
      body,
    },
    true,
  );
  return { id, version, folder };
}
export function reference(file) {
  return { id: file.id, version: file.version, folder };
}
