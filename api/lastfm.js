const USER = process.env.LB_USER || "vrabecak";
const API = "https://api.listenbrainz.org/1/user/" + encodeURIComponent(USER);

async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "vrabec-portfolio" } });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

async function cover(tm) {
  const info = tm.additional_info || {};
  const sp = info.spotify_id || info.origin_url;
  if (sp && sp.includes("open.spotify.com")) {
    try {
      const o = await getJson("https://open.spotify.com/oembed?url=" + encodeURIComponent(sp));
      if (o.thumbnail_url) return o.thumbnail_url;
    } catch (e) {}
  }
  try {
    let m = tm.mbid_mapping;
    if (!m || !m.caa_release_mbid) {
      m = await getJson(
        "https://api.listenbrainz.org/1/metadata/lookup/?artist_name=" +
          encodeURIComponent(tm.artist_name) +
          "&recording_name=" +
          encodeURIComponent(tm.track_name),
      );
    }
    if (m && m.caa_release_mbid && m.caa_id) {
      return `https://coverartarchive.org/release/${m.caa_release_mbid}/${m.caa_id}-250.jpg`;
    }
  } catch (e) {}
  return "";
}

export default async function handler(req, res) {
  try {
    const now = await getJson(API + "/playing-now");
    let tm = now.payload?.listens?.[0]?.track_metadata;
    const live = !!tm;
    if (!tm) {
      const last = await getJson(API + "/listens?count=1");
      tm = last.payload?.listens?.[0]?.track_metadata;
    }

    res.setHeader("Cache-Control", "s-maxage=20, stale-while-revalidate=40");
    if (!tm) {
      res.status(200).json({ recenttracks: { track: [] } });
      return;
    }

    const img = await cover(tm);
    const artist = tm.additional_info?.artist_names?.join(", ") || tm.artist_name || "";
    const track = {
      name: tm.track_name,
      artist: { "#text": artist },
      album: { "#text": tm.release_name || "" },
      url: tm.additional_info?.origin_url || "",
      image: [
        { size: "medium", "#text": img },
        { size: "large", "#text": img },
      ],
    };
    if (live) track["@attr"] = { nowplaying: "true" };

    res.status(200).json({ recenttracks: { track: [track] } });
  } catch (e) {
    res.status(502).json({ error: "listenbrainz request failed" });
  }
}
