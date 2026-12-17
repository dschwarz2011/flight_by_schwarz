const GIST_FILENAME = "flight-by-schwarz-db.json";

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = origin === "https://dschwarz2011.github.io" || origin.startsWith("http://localhost");
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "https://dschwarz2011.github.io",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  };
}

function b64urlEncode(bytes) {
  let str = "";
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  const pad = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signToken(payloadObj, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const payloadB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${b64urlEncode(new Uint8Array(sig))}`;
}

async function verifyToken(token, secret) {
  if (!token || !token.includes(".") || !secret) return null;
  const [payloadB64, sigB64] = token.split(".");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    b64urlDecode(sigB64),
    new TextEncoder().encode(payloadB64)
  );
  if (!valid) return null;
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(payloadB64)));
  if (!payload?.user || !payload?.exp || Date.now() > payload.exp) return null;
  return payload;
}

function normalizeUserKey(raw) {
  const u = (raw || "").trim().toLowerCase();
  if (u === "dschwarz2011" || u === "dmitriy") return "dmitriy";
  if (u === "bbschwarz17" || u === "brittany") return "brittany";
  return null;
}

function getGistIdForUser(userKey, env) {
  if (userKey === "dmitriy") return env.GIST_ID;
  if (userKey === "brittany") return env.GIST_ID_BRITTANY;
  return null;
}

function getDisplayNameForUser(userKey) {
  return userKey === "brittany" ? "Brittany" : "Dmitriy";
}

function normFlightNo(fn) {
  const s = String(fn || "").replace(/\s+/g, "").toUpperCase();
  return s.replace(/^([A-Z0-9]{2})0+(\d+)$/, "$1$2");
}

function sanitizeSharedFlight(f) {
  return {
    flightNo: String(f?.flightNo || "").trim(),
    airline: String(f?.airline || "").trim(),
    airlineName: String(f?.airlineName || f?.airline || "").trim(),
    orig: String(f?.orig || "").trim().toUpperCase(),
    dest: String(f?.dest || "").trim().toUpperCase(),
    date: String(f?.date || "").trim(),
    depTime: String(f?.depTime || "09:00").trim(),
    arrTime: String(f?.arrTime || "11:30").trim(),
    dayOffset: Number(f?.dayOffset || 0),
    distanceMi: Number(f?.distanceMi || 0),
    durationMin: Number(f?.durationMin || 0),
    cabinClass: String(f?.cabinClass || "Economy").trim(),
    aircraft: String(f?.aircraft || "").trim(),
    registration: String(f?.registration || "").trim(),
    status: String(f?.status || "Active").trim(),
    statusLabel: String(f?.statusLabel || "Scheduled").trim(),
  };
}

async function readGistJson(gistId, ghHeaders) {
  const gistRes = await fetch(`https://api.github.com/gists/${gistId}`, { headers: ghHeaders });
  if (!gistRes.ok) {
    throw new Error(`GitHub Gist error ${gistRes.status}`);
  }
  const gistData = await gistRes.json();
  const fileObj = gistData.files?.[GIST_FILENAME] || Object.values(gistData.files || {})[0];
  let parsed = {};
  if (fileObj?.content) {
    parsed = JSON.parse(fileObj.content);
  }
  const flights = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.flights) ? parsed.flights : []);
  const sharedInbox = Array.isArray(parsed.sharedInbox) ? parsed.sharedInbox : [];
  return { parsed: Array.isArray(parsed) ? {} : parsed, flights, sharedInbox };
}

async function writeGistJson(gistId, ghHeaders, nextContent) {
  const patchRes = await fetch(`https://api.github.com/gists/${gistId}`, {
    method: "PATCH",
    headers: { ...ghHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: { content: JSON.stringify(nextContent, null, 2) },
      },
    }),
  });
  if (!patchRes.ok) {
    throw new Error(`GitHub patch failed ${patchRes.status}`);
  }
}

export default {
  async scheduled(controller, env, ctx) {
    const owner = env.GH_OWNER;
    const repo = env.GH_REPO;
    const workflowId = env.GH_WORKFLOW || "gmail-flight-sync.yml";
    const ref = env.GH_REF || "main";

    if (!env.GH_PAT || !owner || !repo) {
      throw new Error("Missing GH_PAT, GH_OWNER, or GH_REPO");
    }

    const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${env.GH_PAT}`,
        "User-Agent": "FlightBySchwarz-CronWorker/1.0",
        "X-GitHub-Api-Version": "2026-03-10",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`GitHub dispatch failed (${res.status}): ${errText}`);
    }
  },

  async fetch(request, env) {
    const cors = corsHeaders(request);
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    const origin = request.headers.get("Origin") || "";
    const allowed = origin === "https://dschwarz2011.github.io" || origin.startsWith("http://localhost");
    if (origin && !allowed) {
      return new Response("Forbidden", { status: 403 });
    }

    const url = new URL(request.url);

    // 1. Flight lookup proxy
    if (url.pathname === "/lookup") {
      if (!env.RAPIDAPI_KEY) {
        return new Response(JSON.stringify({ message: "Missing RAPIDAPI_KEY secret" }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      const flight = normFlightNo(url.searchParams.get("flight"));
      const date = url.searchParams.get("date") || "";
      if (!flight || !date) {
        return new Response(JSON.stringify({ message: "Missing flight or date" }), {
          status: 400,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      const upstream = await fetch(
        `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(flight)}/${encodeURIComponent(date)}?withAircraftImage=false&withLocation=false`,
        {
          headers: {
            "x-rapidapi-key": env.RAPIDAPI_KEY,
            "x-rapidapi-host": "aerodatabox.p.rapidapi.com",
          },
        }
      );
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // 2. Login -> returns cached 90-day HMAC session token
    if (url.pathname === "/auth/login" && request.method === "POST") {
      const { username, password } = await request.json().catch(() => ({}));
      const userKey = normalizeUserKey(username);
      const expected =
        userKey === "dmitriy" ? env.PASSWORD_DMITRIY :
        userKey === "brittany" ? env.PASSWORD_BRITTANY : null;

      if (!expected || !password || password !== expected) {
        return new Response(JSON.stringify({ message: "Invalid username or password" }), {
          status: 401,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      if (!env.SESSION_SECRET) {
        return new Response(JSON.stringify({ message: "Missing SESSION_SECRET on Worker" }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      const displayName = getDisplayNameForUser(userKey);
      const token = await signToken(
        { user: userKey, exp: Date.now() + 90 * 24 * 60 * 60 * 1000 },
        env.SESSION_SECRET
      );
      return new Response(JSON.stringify({ token, user: userKey, displayName }), {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Authenticated routes below
    const authHeader = request.headers.get("Authorization") || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const session = await verifyToken(bearer, env.SESSION_SECRET);
    if (!session) {
      return new Response(JSON.stringify({ message: "Unauthorized" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const userKey = normalizeUserKey(session.user);
    const gistId = getGistIdForUser(userKey, env);
    if (!gistId || !env.GH_PAT) {
      return new Response(JSON.stringify({ message: "Missing Gist or GH_PAT config on Worker" }), {
        status: 500,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const ghHeaders = {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${env.GH_PAT}`,
      "User-Agent": "FlightBySchwarz-Worker/1.0",
      "X-GitHub-Api-Version": "2026-03-10",
    };

    // 3. Flights pull/push
    if (url.pathname === "/flights") {
      try {
        const { parsed, flights, sharedInbox } = await readGistJson(gistId, ghHeaders);

        if (request.method === "GET") {
          return new Response(JSON.stringify({ flights, updatedAt: parsed.updatedAt || null }), {
            status: 200,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }

        if (request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const nextFlights = body.flights;
          const allowEmpty = Boolean(body.allowEmpty);
          if (!Array.isArray(nextFlights)) {
            return new Response(JSON.stringify({ message: "flights must be an array" }), {
              status: 400,
              headers: { ...cors, "Content-Type": "application/json" },
            });
          }
          if (nextFlights.length === 0 && !allowEmpty) {
            return new Response(JSON.stringify({ message: "Refusing empty overwrite" }), {
              status: 400,
              headers: { ...cors, "Content-Type": "application/json" },
            });
          }

          const nextContent = {
            updatedAt: new Date().toISOString(),
            ...(parsed.gmailLastSyncedEpoch !== undefined ? { gmailLastSyncedEpoch: parsed.gmailLastSyncedEpoch } : {}),
            ...(sharedInbox.length > 0 ? { sharedInbox } : {}),
            count: nextFlights.length,
            flights: nextFlights,
          };
          await writeGistJson(gistId, ghHeaders, nextContent);
          return new Response(JSON.stringify({ ok: true, count: nextFlights.length }), {
            status: 200,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }
      } catch (err) {
        return new Response(JSON.stringify({ message: err.message || "Gist error" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    }

    // 4. Collaborators Inbox (auto-clears already-in-diary notices after 5 minutes)
    if (url.pathname === "/collaborators/inbox" && request.method === "GET") {
      try {
        const { parsed, flights, sharedInbox } = await readGistJson(gistId, ghHeaders);
        const now = Date.now();
        const FIVE_MIN_MS = 5 * 60 * 1000;
        const prunedInbox = sharedInbox
          .map(item => {
            const sf = item.flight || item;
            const targetFn = normFlightNo(sf.flightNo);
            const inDiary = flights.some(f => normFlightNo(f.flightNo) === targetFn && f.date === sf.date);
            return { ...item, alreadyInDiary: inDiary };
          })
          .filter(item => {
            if (!item.alreadyInDiary) return true;
            const sharedMs = item.sharedAt ? Date.parse(item.sharedAt) : 0;
            return sharedMs && (now - sharedMs) < FIVE_MIN_MS;
          });

        if (prunedInbox.length !== sharedInbox.length) {
          const toStore = prunedInbox.map(({ alreadyInDiary, ...rest }) => rest);
          const nextContent = {
            updatedAt: new Date().toISOString(),
            ...(parsed.gmailLastSyncedEpoch !== undefined ? { gmailLastSyncedEpoch: parsed.gmailLastSyncedEpoch } : {}),
            ...(toStore.length > 0 ? { sharedInbox: toStore } : {}),
            count: flights.length,
            flights,
          };
          await writeGistJson(gistId, ghHeaders, nextContent);
        }

        return new Response(JSON.stringify({ inbox: prunedInbox }), {
          status: 200,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ message: err.message || "Inbox error" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    }

    // 5. Share a flight with collaborator (always delivers to recipient inbox; recipient sees duplicate status)
    if (url.pathname === "/collaborators/share" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const recipientKey = normalizeUserKey(body.toUser) || (userKey === "dmitriy" ? "brittany" : "dmitriy");
        const recipientGistId = getGistIdForUser(recipientKey, env);
        if (!recipientGistId) {
          return new Response(JSON.stringify({ message: "Recipient Gist not configured" }), {
            status: 500,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }
        const rawItems = Array.isArray(body.flights) ? body.flights : (body.flight ? [body.flight] : []);
        const cleanList = rawItems
          .map(sanitizeSharedFlight)
          .filter(cf => cf.flightNo && cf.orig && cf.dest && cf.date);

        if (!cleanList.length) {
          return new Response(JSON.stringify({ message: "Invalid flight payload" }), {
            status: 400,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }

        const { parsed, flights, sharedInbox } = await readGistJson(recipientGistId, ghHeaders);
        const nextInbox = [...sharedInbox];
        let added = 0;

        for (const cleanFlight of cleanList) {
          const targetFn = normFlightNo(cleanFlight.flightNo);
          const inInbox = nextInbox.some(x => {
            const xf = x.flight || x;
            return normFlightNo(xf.flightNo) === targetFn && xf.date === cleanFlight.date;
          });
          if (!inInbox) {
            nextInbox.unshift({
              shareId: `share_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${added}`,
              fromUser: userKey,
              fromDisplayName: getDisplayNameForUser(userKey),
              sharedAt: new Date().toISOString(),
              flight: cleanFlight,
            });
            added++;
          }
        }

        if (added > 0) {
          const nextContent = {
            updatedAt: new Date().toISOString(),
            ...(parsed.gmailLastSyncedEpoch !== undefined ? { gmailLastSyncedEpoch: parsed.gmailLastSyncedEpoch } : {}),
            sharedInbox: nextInbox,
            count: flights.length,
            flights,
          };
          await writeGistJson(recipientGistId, ghHeaders, nextContent);
        }

        return new Response(JSON.stringify({ ok: true, added }), {
          status: 200,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ message: err.message || "Share error" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    }

    // 6. Accept, Reject, or Clear a shared flight
    if (url.pathname === "/collaborators/respond" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const shareId = String(body.shareId || "");
        const action = String(body.action || "").toLowerCase();
        if (!shareId || (action !== "accept" && action !== "reject" && action !== "clear")) {
          return new Response(JSON.stringify({ message: "Invalid shareId or action" }), {
            status: 400,
            headers: { ...cors, "Content-Type": "application/json" },
          });
        }

        const { parsed, flights, sharedInbox } = await readGistJson(gistId, ghHeaders);
        const item = sharedInbox.find(x => x.shareId === shareId);
        const nextInbox = sharedInbox.filter(x => x.shareId !== shareId);
        let nextFlights = [...flights];
        let isDuplicate = false;

        if (action === "accept" && item) {
          const sf = sanitizeSharedFlight(item.flight || item);
          const targetFn = normFlightNo(sf.flightNo);
          isDuplicate = nextFlights.some(
            f => normFlightNo(f.flightNo) === targetFn && f.date === sf.date
          );
          if (!isDuplicate) {
            nextFlights.unshift({
              id: `fl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              ...sf,
            });
          }
        }

        const nextContent = {
          updatedAt: new Date().toISOString(),
          ...(parsed.gmailLastSyncedEpoch !== undefined ? { gmailLastSyncedEpoch: parsed.gmailLastSyncedEpoch } : {}),
          ...(nextInbox.length > 0 ? { sharedInbox: nextInbox } : {}),
          count: nextFlights.length,
          flights: nextFlights,
        };
        await writeGistJson(gistId, ghHeaders, nextContent);
        return new Response(JSON.stringify({ ok: true, duplicate: isDuplicate, flights: nextFlights, inbox: nextInbox }), {
          status: 200,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ message: err.message || "Respond error" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
    }

    return new Response("Not found", { status: 404, headers: cors });
  },
};
