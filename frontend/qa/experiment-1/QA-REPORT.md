# Relay Intelligent QA Report

Generated: 2026-12-20T11:27:23.951Z

## Executive Summary

| Metric | Result |
|---|---|
| Test groups | 10 |
| Passed | 8 |
| Failed | 2 |
| Execution errors | 0 |
| Pass rate | 80.0% |
| Detected issues | 2 |
| Execution time | 144.8 seconds |

## Release Recommendation

HOLD - Investigate failed tests before release.

## Test Execution Results

| Feature | Risk | Severity | Status | Duration |
|---|---|---|---|---|
| Application availability | 10/10 | critical | PASS | 5.9s |
| Telemetry recovery | 10/10 | critical | FAIL | 27.4s |
| Video fault isolation | 10/10 | critical | PASS | 26.2s |
| Offline synchronization | 10/10 | critical | PASS | 10.4s |
| Incident creation | 9/10 | high | PASS | 8.2s |
| Guest collaboration | 9/10 | high | PASS | 11.8s |
| Live feeds and map stability | 8/10 | high | FAIL | 8.2s |
| Drone request lifecycle | 8/10 | high | PASS | 13.1s |
| Incident history and reporting | 6/10 | medium | PASS | 17.7s |
| Accessibility | 6/10 | medium | PASS | 15.7s |

## Detected Issues


### BUG-001: freshness and recovery

- **Feature:** Telemetry recovery
- **Severity:** critical
- **Risk:** 10/10
- **Category:** Telemetry
- **Status:** Needs investigation
- **Requirements:** REQ-002
- **Probable cause:** Telemetry freshness or connection-state classification is incorrect
- **Evidence:** qa\evidence\REQ-002.json
- **Test location:** incident.spec.js:40

#### Reproduction Steps

1. Start the FlytBase Docker simulator.
2. Start the Relay backend.
3. Enable the same product configuration used in this run.
4. Open a terminal inside frontend.
5. Execute:

```powershell
npx playwright test -g "freshness and recovery"
```

#### Observed Failure

```text
Error: [2mexpect([22m[31mlocator[39m[2m).[22mtoContainText[2m([22m[32mexpected[39m[2m)[22m failed

Locator: locator('dialog')
Expected pattern: [32m/Telemetry:\s*(Disconnected|Stale|Delayed)/i[39m
Received string:  [31m"Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (19s ago) · 16:04:02standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[39m
Timeout: 20000ms

Call log:
[2m  - Expect "toContainText" locator('dialog') with timeout 20000ms[22m
[2m  - waiting for locator('dialog')[22m
[2m    5 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (0s ago) · 16:03:44standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (2s ago) · 16:03:44standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (3s ago) · 16:03:44standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (2s ago) · 16:03:47standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (3s ago) · 16:03:47standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    3 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (4s ago) · 16:03:47standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (5s ago) · 16:03:47standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (6s ago) · 16:03:50standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (7s ago) · 16:03:50standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (8s ago) · 16:03:50standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (9s ago) · 16:03:50standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (9s ago) · 16:03:53standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (10s ago) · 16:03:53standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (11s ago) · 16:03:53standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (12s ago) · 16:03:53standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (13s ago) · 16:03:56standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (14s ago) · 16:03:56standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (15s ago) · 16:03:59standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (16s ago) · 16:03:59standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (17s ago) · 16:03:59standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (18s ago) · 16:03:59standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    2 × locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m      - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (18s ago) · 16:04:02standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m
[2m    - locator resolved to <dialog open="" aria-label="Drone details">…</dialog>[22m
[2m    - unexpected value "Drone detailsdrone-2 · Optical · FlytBaseStream connectedFlytBase WebRTC · Telemetry: Live (19s ago) · 16:04:02standby · 134° · No warningsAltitude0 mBattery4%Speed0 m/sSatellites1818.50254, 73.75999Reference telemetry"[22m

```

---

### BUG-002: phase 1: live feeds, quick presets and stable map markers

- **Feature:** Live feeds and map stability
- **Severity:** high
- **Risk:** 8/10
- **Category:** Live feeds and map stability
- **Status:** Needs investigation
- **Requirements:** REQ-005
- **Probable cause:** Expected and actual application behaviour differ
- **Evidence:** qa\evidence\REQ-005.json
- **Test location:** incident.spec.js:156

#### Reproduction Steps

1. Start the FlytBase Docker simulator.
2. Start the Relay backend.
3. Enable the same product configuration used in this run.
4. Open a terminal inside frontend.
5. Execute:

```powershell
npx playwright test -g "phase 1"
```

#### Observed Failure

```text
Error: [2mexpect([22m[31mreceived[39m[2m).[22mtoBe[2m([22m[32mexpected[39m[2m) // Object.is equality[22m

Expected: [32mtrue[39m
Received: [31mfalse[39m
```

---

## Limitations

- Passing tests do not guarantee a defect-free product.
- Probable causes require developer verification.
- Severity is based on predefined requirement risk.
- Diagnosis is currently rule-based.
- Test-group results do not prove individual requirement coverage.

## Evidence

Raw Playwright reports are available in qa/evidence/.
