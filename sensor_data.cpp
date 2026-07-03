// ============================================================
// CrowdSense — sensor_data.cpp  (SECE Campus — Full Realistic)
// Zones: Main Gate, Parking A, Parking B, Canteen, Juice Corner,
//        Cafe, Dining Hall, Library, Auditorium, Sports Zone
// Schedule:
//   Gate: CLOSED 8:00 PM – 6:00 AM
//   Workers arrive: 6:00–7:00 AM (light activity)
//   Students arrive: 8:00–9:20 AM (parking fills to 80%)
//   Classes start: 9:00 AM
//   Library/Auditorium: fill gradually during class hours
//   Cafe/Juice peak: 10:30–11:00 AM (~50%)
//   Lunch peak: 12:30–2:00 PM (Canteen/Juice/Cafe/Dining ~90%)
//   Departure: 4:00–5:00 PM (gate crowded, parking empties)
//   Parking: 80% full from 9:00 AM to 4:00 PM
//   Bus parking: 9:00 AM – 4:00 PM in designated area
// Compile: g++ -o sensor_data sensor_data.cpp
// Run:     .\sensor_data.exe
// ============================================================
#include <iostream>
#include <string>
#include <cstdlib>
#include <ctime>
#include <cmath>
#include <windows.h>
using namespace std;

const string FIREBASE_URL = "https://crowdsense-f59b7-default-rtdb.firebaseio.com";
const int    INTERVAL     = 8; // seconds between updates

// ── TIME HELPERS ──────────────────────────────────────────────
float getCurrentHour() {
    time_t now = time(0);
    struct tm* lt = localtime(&now);
    return lt->tm_hour + (lt->tm_min / 60.0f);
}

bool isCampusOpen() {
    float h = getCurrentHour();
    return (h >= 6.0f && h < 20.0f);
}

string getTimePeriod() {
    float h = getCurrentHour();
    if (!isCampusOpen())  return "CLOSED";
    if (h < 7.0f)         return "EARLY_WORKERS";
    if (h < 8.0f)         return "WORKERS_ACTIVE";
    if (h < 9.0f)         return "STUDENT_ARRIVAL";
    if (h < 9.5f)         return "MORNING_FILL";
    if (h < 10.5f)        return "CLASSES_RUNNING";
    if (h < 11.0f)        return "BREAK_TIME";
    if (h < 12.0f)        return "PRE_LUNCH";
    if (h < 12.5f)        return "LUNCH_BUILD";
    if (h < 13.5f)        return "LUNCH_PEAK";
    if (h < 14.0f)        return "LUNCH_CLEAR";
    if (h < 16.0f)        return "AFTERNOON";
    if (h < 17.0f)        return "DEPARTURE";
    if (h < 18.0f)        return "EVENING_CLEAR";
    return                        "EVENING_CALM";
}

int calcScore(int crowd, int cap) {
    if (cap <= 0) return 100;
    double score = 100.0 - ((double)crowd / cap * 100.0);
    if (score < 0)   score = 0;
    if (score > 100) score = 100;
    return (int)round(score);
}

// Smooth drift — moves at most 15 per cycle
int driftTo(int current, int target, int cap) {
    int diff = target - current;
    int step = (abs(diff) < 15) ? abs(diff) : 15;
    int next = (diff > 0) ? current + step : current - step;
    next += (rand() % 3) - 1; // ±1 noise
    if (next < 0)   next = 0;
    if (next > cap) next = cap;
    return next;
}

// ── LIBRARY: Gradual fill during class hours + random study spikes ──
int libraryTarget(int cap, float h) {
    if (h < 6.0f)  return 0;
    if (h < 8.0f)  return 2;                        // empty before students

    // 8:00–9:00 AM: a few early studiers
    if (h < 9.0f)  return (int)(cap * 0.08f);

    // 9:00–10:30 AM: first period — some skip, some go to library
    if (h < 10.5f) return (int)(cap * 0.18f) + (rand() % 5);

    // 10:30–11:00 BREAK: students come to study / return books
    if (h < 11.0f) return (int)(cap * 0.35f) + (rand() % 6);

    // 11:00–12:30: second period — moderate, some using library
    if (h < 12.0f) return (int)(cap * 0.22f) + (rand() % 5);

    // 12:00–12:30: pre-lunch — drops as people go eat
    if (h < 12.5f) return (int)(cap * 0.12f);

    // 12:30–2:00 LUNCH: library quieter (everyone eating)
    if (h < 14.0f) return (int)(cap * 0.10f) + (rand() % 4);

    // 2:00–4:00 PM: afternoon — study sessions, project work
    // Random event: group study fills library 25-45%
    if (h < 16.0f) {
        time_t now = time(0);
        struct tm* lt = localtime(&now);
        int minute = lt->tm_min;
        // Group study rush at :05–:25 and :35–:55 of each hour
        if ((minute >= 5 && minute < 25) || (minute >= 35 && minute < 55))
            return (int)(cap * (0.28f + (rand() % 18) / 100.0f));
        return (int)(cap * 0.14f) + (rand() % 5);
    }

    // 4:00–5:00 PM: DEPARTURE — students leave
    if (h < 17.0f) return (int)(cap * 0.12f);

    // Evening wind-down
    if (h < 18.5f) return (int)(cap * 0.05f);
    return 2;
}

// ── AUDITORIUM: Near-empty normally, fills for classes/events ──
int auditoriumTarget(int cap, float h) {
    if (h < 6.0f)  return 0;
    if (h < 8.0f)  return 2;

    // 8:00–9:00: some early gatherings / orientation
    if (h < 9.0f)  return (int)(cap * 0.04f);

    // 9:00–10:30: First session — if a class/seminar is scheduled
    // ~40% chance of a seminar filling auditorium 50–70%
    if (h < 10.5f) {
        if (rand() % 10 < 4)
            return (int)(cap * (0.50f + (rand() % 20) / 100.0f));
        return (int)(cap * 0.03f);
    }

    // 10:30–11:00 BREAK: auditorium empties
    if (h < 11.0f) return (int)(cap * 0.03f);

    // 11:00–12:30: Second session — another seminar chance
    if (h < 12.5f) {
        if (rand() % 10 < 5)
            return (int)(cap * (0.55f + (rand() % 25) / 100.0f));
        return (int)(cap * 0.02f);
    }

    // 12:30–2:00 LUNCH: empty
    if (h < 14.0f) return (int)(cap * 0.02f);

    // 2:00–4:00 PM: Afternoon session / extra classes / events
    if (h < 16.0f) {
        if (rand() % 10 < 4)
            return (int)(cap * (0.45f + (rand() % 30) / 100.0f));
        return (int)(cap * 0.02f);
    }

    // 4:00 PM onwards: departures / any special events winding down
    if (h < 17.5f) return (int)(cap * 0.04f);
    return 2;
}

// ── CROWD TARGETS PER ZONE PER TIME ──────────────────────────
int getTarget(const string& key, int cap, float h) {

    // ── MAIN GATE (cap=200) ───────────────────────────────────
    if (key == "main_gate") {
        if (h < 6.0f)   return 0;
        if (h < 7.0f)   return (int)(cap * 0.10f); // workers arriving
        if (h < 8.0f)   return (int)(cap * 0.25f); // more workers
        if (h < 8.5f)   return (int)(cap * 0.72f); // students rushing
        if (h < 9.2f)   return (int)(cap * 0.92f); // PEAK arrival
        if (h < 10.0f)  return (int)(cap * 0.30f); // settling
        if (h < 16.0f)  return (int)(cap * 0.08f); // quiet all day
        if (h < 16.5f)  return (int)(cap * 0.55f); // departure building
        if (h < 17.0f)  return (int)(cap * 0.90f); // PEAK departure
        if (h < 17.5f)  return (int)(cap * 0.38f); // clearing
        if (h < 18.5f)  return (int)(cap * 0.12f);
        return                   (int)(cap * 0.04f);
    }

    // ── PARKING A (cap=150) ───────────────────────────────────
    // Fills during student arrival 8–9AM, stays 80% full 9AM–4PM
    // College buses occupy ~20 slots 9AM–4PM
    if (key == "parking_a") {
        if (h < 6.0f)   return 0;
        if (h < 7.0f)   return (int)(cap * 0.05f);
        if (h < 8.0f)   return (int)(cap * 0.18f);
        if (h < 8.5f)   return (int)(cap * 0.50f);
        if (h < 9.0f)   return (int)(cap * 0.72f);
        if (h < 9.5f)   return (int)(cap * 0.82f); // 82% — bus + students
        if (h < 16.0f)  return (int)(cap * 0.82f); // stays ~80% full all day
        if (h < 16.5f)  return (int)(cap * 0.75f); // slight drop
        if (h < 17.0f)  return (int)(cap * 0.52f); // students leaving
        if (h < 17.5f)  return (int)(cap * 0.28f); // clearing
        if (h < 18.5f)  return (int)(cap * 0.10f);
        return                   (int)(cap * 0.03f);
    }

    // ── PARKING B (cap=200) ───────────────────────────────────
    if (key == "parking_b") {
        if (h < 6.0f)   return 0;
        if (h < 7.0f)   return (int)(cap * 0.04f);
        if (h < 8.0f)   return (int)(cap * 0.15f);
        if (h < 8.5f)   return (int)(cap * 0.45f);
        if (h < 9.0f)   return (int)(cap * 0.68f);
        if (h < 9.5f)   return (int)(cap * 0.80f); // 80% — buses here too
        if (h < 16.0f)  return (int)(cap * 0.80f); // stays ~80% full
        if (h < 16.5f)  return (int)(cap * 0.72f);
        if (h < 17.0f)  return (int)(cap * 0.48f);
        if (h < 17.5f)  return (int)(cap * 0.24f);
        if (h < 18.5f)  return (int)(cap * 0.08f);
        return                   (int)(cap * 0.02f);
    }

    // ── CANTEEN (cap=120) ─────────────────────────────────────
    if (key == "canteen") {
        if (h < 6.0f)   return 0;
        if (h < 7.5f)   return 5;
        if (h < 10.0f)  return 10;
        if (h < 11.5f)  return 14;
        if (h < 12.0f)  return 20;
        if (h < 12.33f) return 52;
        if (h < 12.5f)  return 80;
        if (h < 12.75f) return 100;
        if (h < 13.5f)  return 108; // PEAK 90%
        if (h < 13.75f) return 96;
        if (h < 14.0f)  return 72;
        if (h < 14.5f)  return 36;
        if (h < 17.0f)  return 15;
        if (h < 18.5f)  return 8;
        return                   3;
    }

    // ── JUICE CORNER (cap=40) ─────────────────────────────────
    if (key == "juice_corner") {
        if (h < 6.0f)   return 0;
        if (h < 8.0f)   return 1;
        if (h < 10.0f)  return 3;
        if (h < 10.5f)  return 10;  // BREAK approaching
        if (h < 11.0f)  return 20;  // BREAK PEAK 50%
        if (h < 11.5f)  return 12;
        if (h < 12.0f)  return 6;
        if (h < 12.33f) return 18;
        if (h < 12.5f)  return 30;
        if (h < 13.5f)  return 36;  // PEAK 90%
        if (h < 14.0f)  return 24;
        if (h < 14.5f)  return 10;
        if (h < 17.0f)  return 5;
        return                   2;
    }

    // ── CAFE (cap=50) ─────────────────────────────────────────
    if (key == "cafe") {
        if (h < 6.0f)   return 0;
        if (h < 8.0f)   return 2;
        if (h < 10.0f)  return 5;
        if (h < 10.5f)  return 14;  // building
        if (h < 11.0f)  return 25;  // BREAK PEAK 50%
        if (h < 11.5f)  return 16;
        if (h < 12.0f)  return 8;
        if (h < 12.33f) return 22;
        if (h < 12.5f)  return 36;
        if (h < 13.5f)  return 45;  // PEAK 90%
        if (h < 14.0f)  return 32;
        if (h < 14.5f)  return 14;
        if (h < 17.0f)  return 7;
        return                   3;
    }

    // ── DINING HALL (cap=160) — Day scholars lunch 12:30–2PM ──
    if (key == "dining_hall") {
        if (h < 6.0f)   return 0;
        if (h < 7.5f)   return 8;
        if (h < 10.0f)  return 12;
        if (h < 12.0f)  return 18;
        if (h < 12.33f) return 55;
        if (h < 12.5f)  return 100;
        if (h < 13.5f)  return 144; // PEAK 90%
        if (h < 14.0f)  return 112;
        if (h < 14.5f)  return 60;
        if (h < 15.0f)  return 25;
        if (h < 18.5f)  return 10;
        return                   5;
    }

    // ── LIBRARY (cap=60) — Gradual fill with class pattern ────
    if (key == "library") {
        return libraryTarget(cap, h);
    }

    // ── AUDITORIUM (cap=300) — Classes/seminar based ──────────
    if (key == "auditorium") {
        return auditoriumTarget(cap, h);
    }

    // ── SPORTS ZONE (cap=120) ─────────────────────────────────
    if (key == "sports_zone") {
        if (h < 6.0f)   return 0;
        if (h < 7.5f)   return 48;  // morning sports 40%
        if (h < 9.0f)   return 22;  // students heading to class
        if (h < 16.0f)  return 6;   // very quiet during class
        if (h < 17.0f)  return 40;  // after class 33%
        if (h < 18.5f)  return 55;  // AMBER 46%
        return                   15;
    }

    return 0;
}

// ── BUILD JSON FOR FIREBASE ────────────────────────────────────
string buildJson(const string& name, const string& area, int cap,
                 int crowd, int score, const string& period) {
    return "{\\\"name\\\":\\\"" + name + "\\\","
           "\\\"area\\\":\\\"" + area + "\\\","
           "\\\"capacity\\\":" + to_string(cap) + ","
           "\\\"crowd_count\\\":" + to_string(crowd) + ","
           "\\\"safety_score\\\":" + to_string(score) + ","
           "\\\"time_period\\\":\\\"" + period + "\\\","
           "\\\"campus_open\\\":" + (isCampusOpen() ? "true" : "false") + "}";
}

// ── SEND TO FIREBASE VIA POWERSHELL ───────────────────────────
void sendToFirebase(const string& key, const string& json) {
    string url = FIREBASE_URL + "/locations/" + key + ".json";
    string cmd =
        "powershell -Command \"Invoke-WebRequest -Uri '" + url + "' "
        "-Method PUT -ContentType 'application/json' "
        "-Body '" + json + "' -UseBasicParsing | Out-Null\"";
    int r = system(cmd.c_str());
    cout << (r == 0 ? "  OK : " : "  ERR: ") << key << endl;
}

string statusLabel(int score) {
    if (score >= 70) return "[GREEN]  ";
    if (score >= 40) return "[AMBER]  ";
    return                  "[RED]    ";
}

int main() {
    srand((unsigned int)time(0));

    struct { string key, name, area; int cap; } locs[] = {
        { "main_gate",    "Main Gate",        "Campus Entry",    200 },
        { "parking_a",    "Parking Block A",  "North Campus",    150 },
        { "parking_b",    "Parking Block B",  "South Campus",    200 },
        { "canteen",      "Main Canteen",      "Central Zone",    120 },
        { "juice_corner", "Juice Corner",      "Central Zone",     40 },
        { "cafe",         "Campus Cafe",       "Block B Ground",   50 },
        { "dining_hall",  "Dining Hall",       "Hostel Block",    160 },
        { "library",      "Library Entrance", "East Wing",         60 },
        { "auditorium",   "Auditorium Gate",  "Main Building",    300 },
        { "sports_zone",  "Sports Complex",   "West Campus",      120 }
    };
    int n = 10;

    float initH = getCurrentHour();
    int crowd[10];
    for (int i = 0; i < n; i++) {
        if (isCampusOpen())
            crowd[i] = getTarget(locs[i].key, locs[i].cap, initH);
        else
            crowd[i] = 0;
    }

    cout << "=========================================" << endl;
    cout << "  CrowdSense SECE — 10 Zone Simulator    " << endl;
    cout << "  Gate: CLOSED 8:00 PM - 6:00 AM         " << endl;
    cout << "  Lunch peak: 12:30-2:00 PM              " << endl;
    cout << "  Break crowd: 10:30-11:00 AM            " << endl;
    cout << "  Parking ~80% full: 9:00 AM - 4:00 PM  " << endl;
    cout << "  Library: Gradual class-time fill       " << endl;
    cout << "  Auditorium: Session-based crowd        " << endl;
    cout << "=========================================" << endl << endl;

    int cycle = 1;
    while (true) {
        float  h      = getCurrentHour();
        bool   open   = isCampusOpen();
        string period = getTimePeriod();

        time_t now = time(0);
        struct tm* lt = localtime(&now);
        char timeBuf[20];
        strftime(timeBuf, sizeof(timeBuf), "%I:%M %p", lt);

        cout << "--- Cycle #" << cycle << " | " << timeBuf
             << " | " << period << " ---" << endl;

        for (int i = 0; i < n; i++) {
            int c = 0, score = 100;

            if (open) {
                int target = getTarget(locs[i].key, locs[i].cap, h);
                crowd[i] = driftTo(crowd[i], target, locs[i].cap);
                c        = crowd[i];
                score    = calcScore(c, locs[i].cap);
            } else {
                crowd[i] = 0;
            }

            string json = buildJson(locs[i].name, locs[i].area,
                                    locs[i].cap, c, score, period);
            cout << "  " << statusLabel(score)
                 << locs[i].name
                 << " | Score:" << score
                 << " | People:" << c << "/" << locs[i].cap << endl;
            sendToFirebase(locs[i].key, json);
        }
        cout << endl << "  Waiting " << INTERVAL << "s..." << endl << endl;
        Sleep(INTERVAL * 1000);
        cycle++;
    }
    return 0;
}