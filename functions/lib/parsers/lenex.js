"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.lenexParser = void 0;
exports.formatLenexTime = formatLenexTime;
exports.lapSplits = lapSplits;
// SPORTSYSTEMS "swim-results.js" site: a JS app reading LENEX XML files.
//   XML/Schedule.xml  — meet, sessions and events (with status once seeded/swum)
//   XML/E{number}.xml — one event: heats, entries (start list) and results/rankings
const cheerio = __importStar(require("cheerio"));
const http_1 = require("../http");
const SCHEDULE_PATH = 'XML/Schedule.xml';
const eventPath = (num) => `XML/E${num}.xml`;
async function fetchXml(url) {
    // LENEX files from SPORTSYSTEMS are iso-8859-1
    const xml = await (0, http_1.fetchPage)(url, 'latin1');
    if (!xml || !xml.trimStart().startsWith('<?xml'))
        return null;
    return cheerio.load(xml, { xml: true });
}
/** "00:01:02.34" → "1:02.34", "00:00:28.10" → "28.10". Zero/empty → "". */
function formatLenexTime(t) {
    if (!t)
        return '';
    const m = t.match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
    if (!m)
        return t;
    const h = parseInt(m[1]), min = parseInt(m[2]), sec = m[3];
    if (h === 0 && min === 0 && parseFloat(sec) === 0)
        return '';
    if (h > 0)
        return `${h}:${String(min).padStart(2, '0')}:${sec.padStart(5, '0')}`;
    if (min > 0)
        return `${min}:${sec.padStart(5, '0')}`;
    return sec.replace(/^0(\d\.)/, '$1');
}
/** "2026-11-28" → "28/11/2026" (the app and race_dates use dd/mm/yyyy). */
function formatDate(d) {
    const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : d;
}
function athleteName($, a) {
    const first = $(a).attr('nameprefix') || $(a).attr('firstname') || '';
    return `${first} ${$(a).attr('lastname') || ''}`.trim();
}
function ageGroupLabel($, g) {
    const name = $(g).attr('name');
    if (name)
        return name;
    const min = $(g).attr('agemin') || '-1', max = $(g).attr('agemax') || '-1';
    const pad = (n) => n.padStart(2, '0');
    if (min === '-1' && max === '-1')
        return 'Open';
    if (max === '-1')
        return `${pad(min)} Yrs/Over`;
    if (min === '-1')
        return `${pad(max)} Yrs/Under`;
    if (min === max)
        return `${pad(min)} Yrs`;
    return `${pad(min)}-${pad(max)} Yrs`;
}
function inAgeGroup($, g, age) {
    const min = parseInt($(g).attr('agemin') || '-1'), max = parseInt($(g).attr('agemax') || '-1');
    return (min < 0 || age >= min) && (max < 0 || age <= max);
}
/** Map LENEX result status to the markers the app understands in `time`. */
function statusTime(status) {
    switch (status.toUpperCase()) {
        case 'DSQ':
        case 'DQ':
        case 'DNF': return 'DQ';
        case 'DNS':
        case 'SICK':
        case 'WDR': return 'DNA';
        default: return null;
    }
}
const isTime = (t) => /^(\d+:)*\d+\.\d+$/.test(t);
const optional = (k, v) => (v && v.trim() ? { [k]: v.trim() } : {});
/**
 * Cumulative time at every 50m, e.g. 200m → ["40.84", "1:26.04", "2:12.10", "2:58.19"].
 * LENEX splits are cumulative and include the finish. Only returned when every 50 is present.
 */
function lapSplits($, r, distance) {
    if (distance < 100 || distance % 50)
        return null;
    const at = new Map();
    $(r).find('SPLITS > SPLIT').each((_, s) => {
        // missing splits come through as "NT": only real times count
        const t = formatLenexTime($(s).attr('swimtime'));
        if (isTime(t))
            at.set(parseInt($(s).attr('distance') || '0'), t);
    });
    if (!at.has(distance)) {
        const fin = formatLenexTime($(r).attr('swimtime'));
        if (isTime(fin))
            at.set(distance, fin);
    }
    const out = [];
    for (let d = 50; d <= distance; d += 50) {
        const t = at.get(d);
        if (!t)
            return null;
        out.push(t);
    }
    return out;
}
async function parseEvent(baseUrl, eventId, eventName) {
    const $ = await fetchXml(baseUrl + eventPath(eventId));
    const results = [];
    const startList = [];
    if (!$)
        return { results, startList };
    const timestamp = new Date().toISOString();
    const event = $(`EVENT[number="${eventId}"]`).first();
    const heatNumbers = new Map();
    event.find('HEATS > HEAT').each((_, h) => { heatNumbers.set($(h).attr('heatid') || '', $(h).attr('number') || ''); });
    // resultid → { place, age group } from the age-group rankings
    const ageGroups = event.find('AGEGROUPS > AGEGROUP').toArray();
    const ranking = new Map();
    for (const g of ageGroups) {
        const label = ageGroupLabel($, g);
        $(g).find('RANKINGS > RANKING').each((_, r) => {
            const id = $(r).attr('resultid') || '';
            const place = $(r).attr('place') || '';
            if (!ranking.has(id))
                ranking.set(id, []);
            ranking.get(id).push({ place: place === '-1' || place === '0' ? '' : place, ageGroup: label });
        });
    }
    const distance = parseInt(event.find('SWIMSTYLE').first().attr('distance') || '0');
    $('CLUB').each((_, club) => {
        const clubName = $(club).attr('name') || $(club).attr('shortname') || $(club).attr('code') || '';
        const clubCode = $(club).attr('code') || '';
        $(club).find('ATHLETES > ATHLETE').each((_, a) => {
            const name = athleteName($, a);
            const age = $(a).attr('age') || '';
            // `license` is the swimmer's registration number, stable across meets (`athleteid` is per meet).
            // Optional fields are only set when present: Firestore rejects undefined values.
            const ids = { ...optional('swimmer_id', $(a).attr('license')), ...optional('club_code', clubCode) };
            $(a).find(`ENTRIES > ENTRY[eventid="${eventId}"]`).each((_, e) => {
                const heatId = $(e).attr('heatid');
                const lane = $(e).attr('lane');
                if (!heatId || !lane || $(e).attr('status'))
                    return; // withdrawn / unseeded
                startList.push({
                    event_id: eventId, event_name: eventName,
                    heat: heatNumbers.get(heatId) || '', lane, name, age, club: clubName,
                    seed_time: formatLenexTime($(e).attr('entrytime')) || 'NT', timestamp, ...ids,
                });
            });
            $(a).find(`RESULTS > RESULT[eventid="${eventId}"]`).each((_, r) => {
                const status = $(r).attr('status') || '';
                const time = statusTime(status) ?? formatLenexTime($(r).attr('swimtime'));
                if (!time)
                    return;
                const split50 = $(r).find('SPLITS > SPLIT[distance="50"]').attr('swimtime');
                const splits = statusTime(status) ? null : lapSplits($, r, distance);
                const base = {
                    event_id: eventId, event_name: eventName, name, age, club: clubName, time,
                    wa_points: $(r).attr('points') || '', split_50: formatLenexTime(split50), timestamp,
                    ...ids, ...(splits ? { splits } : {}),
                };
                let ranks = ranking.get($(r).attr('resultid') || '');
                if (!ranks?.length) {
                    // Unranked (e.g. DQ) — attribute to the age group the swimmer falls in.
                    const g = ageGroups.find(g => inAgeGroup($, g, parseInt(age)));
                    ranks = [{ place: '', ageGroup: g ? ageGroupLabel($, g) : 'Unknown' }];
                }
                for (const { place, ageGroup } of ranks)
                    results.push({ ...base, place, age_group: ageGroup });
            });
        });
    });
    return { results, startList };
}
exports.lenexParser = {
    format: 'lenex',
    detect: (indexHtml) => /SwimResults\.mount|Schedule\.xml/.test(indexHtml),
    async scrape(baseUrl) {
        const $ = await fetchXml(baseUrl + SCHEDULE_PATH);
        if (!$)
            throw new Error(`Could not load ${baseUrl}${SCHEDULE_PATH}`);
        const title = $('MEET').first().attr('name') || '';
        const events = {};
        const sessions = [];
        const published = [];
        $('SESSION').each((_, s) => {
            const ids = [];
            $(s).find('EVENTS > EVENT').each((_, ev) => {
                const id = $(ev).attr('number') || $(ev).attr('eventid') || '';
                if (!id)
                    return;
                const name = `${id} ${$(ev).find('SWIMSTYLE').attr('name') || ''}`.trim();
                events[id] = name;
                ids.push(id);
                // Event files only exist once the event has been seeded
                if ($(ev).attr('status'))
                    published.push([id, name]);
            });
            sessions.push({
                session_number: parseInt($(s).attr('number') || '0'),
                date: formatDate($(s).attr('date') || ''),
                start_time: $(s).attr('daytime') || '',
                events: ids,
            });
        });
        const results = {};
        const startLists = {};
        for (const [id, name] of published) {
            const ev = await parseEvent(baseUrl, id, name);
            if (ev.results.length)
                results[id] = ev.results;
            if (ev.startList.length)
                startLists[id] = ev.startList;
        }
        return { title, events, sessions, results, startLists };
    },
};
//# sourceMappingURL=lenex.js.map