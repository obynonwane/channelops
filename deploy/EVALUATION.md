# Evaluation log

This file holds the process data for learning goal 5 (learn from process data: measure deployment time and
failures, then reflect). It also indexes the evidence for the other four goals. All times are UTC.

Backlog items this file serves: DEV-008 (method and protocol), DEV-028 (manual baseline),
DEV-037 (failure and recovery), DEV-040 (clean rebuild), DEV-041 (comparison), DEV-043 (report and reflection).

**Contents:** [What we measure](#what-we-measure) · [Trial plan](#trial-plan-and-safe-failure-scenarios) · [Limitations](#limitations) · [Manual deployments](#results-manual-deployments) · [Pipeline data](#results-image-build-pipeline) · [Failure log](#failure-and-incident-log) · [Retrospective](#retrospective) · [Evidence index](#evidence-index)

The definitions and trial counts below are **proposed**. Agree them before the baseline run, then change
the word "proposed" to "agreed" with a date.

---

## What we measure

### Manual deployment (the baseline)

One trial is a full cycle: create the server, deploy the release, verify it. Record a timestamp at each point
(`date -u +%H:%M:%S` in the terminal is enough).

+-------+------------------------------------------------------+
| Point | Event                                                |
+=======+======================================================+
| T0    | You type `yes` to `terraform apply`                  |
+-------+------------------------------------------------------+
| T1    | `terraform apply` prints `Apply complete`            |
+-------+------------------------------------------------------+
| T2    | `dig` shows the new IP for app, admin and api        |
+-------+------------------------------------------------------+
| T3    | `ansible-playbook` starts (after the vault password) |
+-------+------------------------------------------------------+
| T4    | Ansible prints the `PLAY RECAP`                      |
+-------+------------------------------------------------------+
| T5    | The outside smoke script prints `SMOKE PASSED`       |
+-------+------------------------------------------------------+

+----------------+-------------+----------------------------------------------------+
| Duration       | Calculation | What it shows                                      |
+================+=============+====================================================+
| Infrastructure | T1 - T0     | Terraform speed                                    |
+----------------+-------------+----------------------------------------------------+
| DNS wait       | T2 - T1     | Human copy step plus propagation, the biggest wait |
+----------------+-------------+----------------------------------------------------+
| Configuration  | T4 - T3     | Ansible speed                                      |
+----------------+-------------+----------------------------------------------------+
| Verification   | T5 - T4     | Time to prove it works from outside                |
+----------------+-------------+----------------------------------------------------+
| **Total**      | T5 - T0     | The headline number                                |
+----------------+-------------+----------------------------------------------------+

Also record the **manual steps** needed in each trial. Today they are: copy the IP into Namecheap, edit
`inventory/hosts.ini`, and type the vault password.

### Automated deployment (later, DEV-029)

Start: the workflow is triggered. End: the workflow's smoke check passes. Compare against the manual total.

### Recovery

Start: a failure is injected or detected. End: the outside smoke script passes on the restored release.

**Results (trial 2, 2026-11-28, live server, no database touched):**

+----------------+------------------------+------------------------+-------------------------+-------------------------+
| Test           | Detected by            | Time                   | Human steps             | Outcome                 |
+================+========================+========================+=========================+=========================+
| 1. Stop the    | The outside probe:     | The recovery command   | 2 commands. The first   | Recovered,              |
| `api`          | `/health/ready` gave   | itself takes 12 s. The | (`docker compose up     | `SMOKE PASSED`          |
| container      | 502 within 4 s. Web    | outage was 5 min 18 s  | -d`) failed:            |                         |
| (09:25:10)     | and admin stayed up    | (09:25:10 to 09:30:28) | `permission denied` on  |                         |
|                | (200 and 307)          | because the first      | `/opt/channelops/env/   |                         |
|                |                        | recovery command       | api.env`, which is      |                         |
|                |                        | failed                 | root-only. The second   |                         |
|                |                        |                        | used `sudo`             |                         |
+----------------+------------------------+------------------------+-------------------------+-------------------------+
| 2. Deploy a    | Ansible failed at      | The run stopped after  | 0 to keep the site up.  | The running release was |
| tag that does  | "Pull the release      | 1 min 47 s             | 1 to restore the tag    | untouched: containers   |
| not exist      | images" after 1.1 s:   |                        |                         | still v0.1.1, no        |
| (`v9.9.9`,     | `manifest ... not      |                        |                         | restart, site 200. But  |
| 09:38:44)      | found`                 |                        |                         | the host `.env` was     |
|                |                        |                        |                         | left pointing at        |
|                |                        |                        |                         | `v9.9.9` (incident 20)  |
+----------------+------------------------+------------------------+-------------------------+-------------------------+
| 2b. Same test  | Ansible failed at the  | 6 s for the recovery   | 0 to restore the        | The settings file was   |
| repeated with  | pull after 1.1 s (the  | check `sudo docker     | settings (done by the   | restored to `v0.1.1` by |
| the DEV-060    | whole run took 1 min   | compose up -d --wait`  | run); 1 command, the    | the run and the         |
| fix (trial 3,  | 49 s)                  |                        | recovery check          | containers were         |
| 12:29:57)      |                        |                        |                         | untouched. This         |
|                |                        |                        |                         | verifies the            |
|                |                        |                        |                         | **failure-before-start* |
|                |                        |                        |                         | * case on a real        |
|                |                        |                        |                         | server; the             |
|                |                        |                        |                         | failure-after-start     |
|                |                        |                        |                         | case (where `.env` must |
|                |                        |                        |                         | be left alone) is       |
|                |                        |                        |                         | covered only by the     |
|                |                        |                        |                         | localhost tests         |
+----------------+------------------------+------------------------+-------------------------+-------------------------+
| 3. Smoke       | Not run                | n/a                    | n/a                     | Needs DEV-031 (rollback |
| failure then   |                        |                        |                         | script), which is not   |
| roll back      |                        |                        |                         | built                   |
+----------------+------------------------+------------------------+-------------------------+-------------------------+

---

## Trial plan and safe failure scenarios

**Trials: 3 manual trials were run** (2026-11-27 and 2026-11-28), the last one being the demo run. The scenarios below were the plan; the results are further down.
Let's Encrypt allows 5 identical certificates a week for the same set of names (each of our three names is its own set). By the
operator's own tally (two deploys on 2026-11-26, trials 1, 2 and 3), **five have been used, so there is no headroom**. The real
count was never checked on `crt.sh`; trial 3 was issued without a rate-limit error, which only shows the fifth was allowed, not that
any are left. The earliest certificates from 2026-11-26 stop counting around 2026-12-03 (the window is rolling). The decision was to run
without checking, because the deployment has an HTTP-only fallback (`channelops_tls_enabled: false`, see [RUNBOOK.md](RUNBOOK.md))
that makes the limit a nuisance, not a blocker. Any rebuild before about 2026-12-03 should use that fallback.

**Safe failure scenarios (planned; 1 and 2 were run, 3 was not), none of which touch the database:**

1. Stop one container (`docker compose stop api`), then recover with `docker compose up -d` and verify.
2. Deploy an image tag that does not exist. The deploy should fail before replacing anything, and the
   previous release should keep running.
3. Deploy a release that fails the smoke check, then roll back to the previous tag (needs DEV-031).

Record for each: what was done, what detected it, time to recover, and what a human had to do.

---

## Limitations

State these in the report. Do not generalise from a few trials.

- Very few trials, one region (`ap-south-1`), one person, one network.
- DNS propagation and the human copy step dominate the total, and they vary a lot.
- Image build times vary with the layer cache. A cached build can take under a minute, while the slowest web build took about 20 minutes.
- Durations in the pipeline table are wall-clock from run creation to last update. They include queueing and
  any re-runs, so they are approximate.
- The first deploy was done while troubleshooting and its timings were not recorded, so it is not a baseline.

---

## Results: manual deployments

+------------+------------+---------+-------+------------+------------+--------+------------+------------+-------------+
| Trial      | Date       | Release | Infra | DNS wait   | Config     | Verify | Total      | Outcome    | Manual      |
|            |            |         |       |            |            |        |            |            | steps       |
+============+============+=========+=======+============+============+========+============+============+=============+
| 0 (not a   | 2026-11-26 | v0.1.0  | n/r   | n/r        | n/r        | n/r    | n/r        | Success    | 3           |
| base)      |            |         |       |            |            |        |            |            |             |
+------------+------------+---------+-------+------------+------------+--------+------------+------------+-------------+
| 1          | 2026-11-27 | v0.1.1  | 30 s* | 70 min     | 5 min 19 s | 5 s    | 1 h 51 min | Success; 5 | 3 planned,  |
| (rehearsal |            |         |       |            |            |        |            | incidents  | 2 unplanned |
| )          |            |         |       |            |            |        |            | (incident  |             |
|            |            |         |       |            |            |        |            | 18, not    |             |
|            |            |         |       |            |            |        |            | idempotent |             |
|            |            |         |       |            |            |        |            | , fixed    |             |
|            |            |         |       |            |            |        |            | afterwards |             |
|            |            |         |       |            |            |        |            | in PR 14)  |             |
+------------+------------+---------+-------+------------+------------+--------+------------+------------+-------------+
| 2          | 2026-11-28 | v0.1.1  | 41 s  | 2 min 45 s | 5 min 00 s | 5 s    | 10 min 25  | Success,   | 2           |
| (rehearsal |            |         |       |            |            |        | s          | second run | (Namecheap, |
| )          |            |         |       |            |            |        |            | `changed=  | vault       |
|            |            |         |       |            |            |        |            | 0`         | password)   |
+------------+------------+---------+-------+------------+------------+--------+------------+------------+-------------+
| 3 (demo    | 2026-11-28 | v0.1.1  | 40 s  | 1 min 51 s | 5 min 09 s | 5 s    | 16 min 13  | Success    | 2 planned,  |
| run)       |            |         |       |            |            |        | s*         | after one  | 1 unplanned |
|            |            |         |       |            |            |        |            | failed     | (host key)  |
|            |            |         |       |            |            |        |            | attempt;   |             |
|            |            |         |       |            |            |        |            | second run |             |
|            |            |         |       |            |            |        |            | `changed=  |             |
|            |            |         |       |            |            |        |            | 0`         |             |
+------------+------------+---------+-------+------------+------------+--------+------------+------------+-------------+

`n/r` means not recorded. Trial 0 facts: `terraform apply` created 13 resources (the instance took 17 s, the
Elastic IP 3 s), cloud-init finished at 14:15:25, Ansible ended with `ok=43 changed=27 failed=0`, and the
outside smoke check passed at about 15:45. The gap includes troubleshooting an intermittent SSH timeout, so it
says nothing about normal speed.

Notes per trial (what went wrong, what a human had to fix):

- Trial 1 (2026-11-27, times in UTC, T0 10:31:29 to T5 12:22:57):
  - The columns add up to about 76 min of the 1 h 51 min total. The rest, roughly 35 min, is human and recovery time
    that no column holds, mainly the wrong `hosts.ini` and the VPN tunnel (incidents 15 and 17) and waiting between
    steps. The capacity failure (incident 14, about 10 min) ran before the apply that is counted as Infra. These
    figures are approximate and overlap; they are not meant to sum exactly. Manual steps: 3 planned (Namecheap, `hosts.ini`, vault password) and
    2 unplanned (firewall address, zone switch).
  - *Infra: the first apply hit `InsufficientInstanceCapacity` in `ap-south-1a` and lost about 10 minutes
    (incident 14). The apply that worked, in `ap-south-1b`, took 30 s (10:41:16 to 10:41:46).
  - DNS wait 70 min (10:41:46 to 11:52:01): the TTL was 30 minutes, not 1, and the records were changed late
    (incident 16). This is human time, not machine time.
  - Config: Ansible 12:06:52 to 12:12:11, `ok=43 changed=27 failed=0`, `SMOKE PASSED`. A first attempt at
    11:59 failed with `UNREACHABLE` (incidents 15 and 17).
  - Verify: the outside smoke check passed in 5 s. Certificates are real Let's Encrypt ones, valid to 2027-02-25.
  - Extra checks: `certbot renew --dry-run` passed for all three names. A reboot brought SSH back in 126 s and the
    API ready in 134 s with no manual step. A **second Ansible run was not idempotent** (`changed=5`, incident 18).
  - Teardown: 2 min 43 s (12:53:15 to 12:55:58), AWS checked empty afterwards.
  - Not tested: sign-in with a real account, and the portal and branding pages (DEV-052, DEV-047). The decision
    not to create a test account in the live database was made on purpose.
- Trial 2 (2026-11-28, times in UTC, T0 09:05:54 to T5 09:16:19, with the idempotency fix from PR 14):
  - Infra 41 s (first try, `availability_zone_index=1`). Server created in 16 s.
  - DNS wait 2 min 45 s (09:06:35 to 09:09:20, apply finished to all three names resolving). The records had a 60 s TTL this time (trial 1: 70 min).
  - Config: Ansible 09:10:05 to 09:15:05, `ok=47 changed=27 failed=0`, `SMOKE PASSED`. Outside smoke 5 s.
  - **Second Ansible run 09:17:41 to 09:19:21 (1 min 40 s): `ok=41 changed=0 failed=0`.** The HTTP-phase nginx tasks
    were skipped, nginx was not reloaded, the container fingerprint did not change, and the site stayed at 200.
    Trial 1 was `changed=5`. This meets the DEV-020 criterion.
  - Manual steps: 2 (Namecheap records, vault password). `hosts.ini` was updated by the assistant from the
    Terraform output, so the wrong-address mistake of trial 1 could not repeat.
  - Teardown 1 min 16 s (09:41:47 to 09:43:03), AWS checked empty afterwards.
  - From the first `apply` to a working site: 10 min 25 s, against 1 h 51 min in trial 1.
- *Trial 3's 16 min 13 s includes the failed first Ansible attempt and the wait behind it (about 6 min); without that delay it
  would have been about 10 min, as in trial 2.
- Trial 3 (2026-11-28, times in UTC, T0 12:09:04 to T5 12:25:17, with the preflight checks, the DEV-060 fix and the 1-minute TTL):
  - Preflight `before` passed (it had failed twice earlier the same day because WARP was back on, which is what it is for).
  - Infra 40 s; DNS 1 min 51 s (apply finished 12:09:44, all three names resolving 12:11:35); `preflight.sh after` passed all 10
    checks on a live server for the first time.
  - Config: the first Ansible attempt (12:12:28) failed with `UNREACHABLE ... Connection closed` because the SSH host-key
    prompt sat unanswered for about 3 minutes (incident 21). The second attempt, 12:18:20 to 12:23:29, took 5 min 09 s,
    `ok=49 changed=27 failed=0`, `SMOKE PASSED`, and the Let's Encrypt certificates were issued without a rate-limit error
    (the certificate count was not checked on `crt.sh`, by decision).
  - Verify: the outside smoke check passed in 5 s. The HTTP-to-HTTPS redirect was checked live: all three names return a
    301 to `https://` (this closes the gap noted for DEV-023).
  - The total of 16 min 13 s includes the failed first attempt and the wait behind it (about 6 min). Without the host-key
    delay the first apply to a working site would have been about 10 min, as in trial 2.
  - **Second Ansible run 12:26:06 to 12:27:58 (1 min 52 s): `ok=43 changed=0 failed=0`** on a live server with real
    certificates. (43 `ok`, not 41, because the DEV-060 fix added two small bookkeeping tasks.)
  - **Failure test 2 repeated** (12:29:57 to 12:31:46, a tag that does not exist): the pull failed after 1.1 s, the rescue
    ran "Put the previous release settings back" (`changed`) and printed that the settings were put back; the settings
    file again named `v0.1.1`, the containers were untouched (healthy, up 9 minutes), and `sudo docker compose up -d --wait`
    finished in 6 s without trying to pull the missing image. **The failure-before-start case of DEV-060 is verified on a real
    server**; the failure-after-start case (settings left alone) is covered only by the localhost tests.
  - Teardown 1 min 06 s (12:33:05 to 12:34:11), AWS checked empty afterwards.

### Monitoring run (2026-11-28, one run, not a trial)

One t4g.medium in ap-south-1 (server created 20:11 UTC), the application plus the monitoring stack (DEV-033 to 036). Times are UTC from the
terminal output and from the server.

- **First deployment attempt, 20:15 to 20:17.** The application part passed. The monitoring part stopped at its settings check because
  the Grafana admin password in the vault did not match the allowed characters (an input error, caught by design). A second run
  (about 20:25) deployed monitoring, and its smoke test failed three checks (below).
- **Defects the first run found** (recorded in #100, fixed in PR #101):
  1. nginx kept its old settings: the reload is an Ansible handler, and handlers do not run when a later step fails, so port 80 had no
     listener after the first failure. The re-run changed nothing and so never reloaded. Fixed by reloading at once (`flush_handlers`).
  2. The smoke test wrote its credential test line with `docker exec ... > /proc/1/fd/1` into the redis container; the container runtime
     denied it, even as root or as the container's own user. Fixed by writing it from a short-lived container labelled `service=smoke`.
  3. The test's fake Telegram token used letters for the bot id, so the (correct) pattern for real tokens did not match it. Fixed in the test.
- **Smoke test after the fixes, `MONITORING SMOKE PASSED`:** all 7 scrape targets up; CPU, memory and disk collected; the API, web and
  admin probes ok; 4 alert rules loaded; Alertmanager ready and connected to Prometheus; Loki ready, retention 1 week; a deliberate nginx
  error found by a log query; labels `service` and `env` present; timestamps current; client addresses masked; password, bearer token,
  JSON secret, Telegram token and email address stored as `[REDACTED]`; Grafana up, anonymous access and sign-up refused (401), both data
  sources healthy, both dashboards provisioned, the read-only account sees 2 dashboards and gets 403 on admin functions.
- **Failure exercise (DEV-036, DEV-037):** test notification sent 20:32:43 (one email counted, none failed). The api container was stopped
  at 20:33:46; `ServiceDown` was pending at 20:34:32 and firing at 20:36:32 (**2 min 46 s** after the stop, the 2-minute rule plus one
  scrape); the first emails were counted by 20:37:02. The web probe fired too (explained in the incident note below). The api was started at 20:43:17, the alert cleared at 20:44:03 (**46 s**) and the resolved email was counted at
  20:47:03, the 5-minute grouping interval. Alertmanager counted 6 emails sent and 0 failed in total.
- **Incident note (DEV-037): stopping the api with monitoring on.**
  - *Detection and recovery times:* stop 20:33:46; alert firing 20:36:32 (2 min 46 s); first emails counted by 20:37:02; start 20:43:17;
    alert cleared 20:44:03; resolved email 20:47:03. Recovery itself took 46 s for the alert to clear; the service answered again as soon as the
    container was up.
  - *What the data showed (read from Loki and Prometheus, the same stores Grafana reads; Grafana's own screens were not used for this):*
    the api probe failed (container stopped). The web probe failed too, but the web page kept answering **HTTP 200** the whole time: each
    probe took **5.0 s**, which is the probe's timeout, against 3.2 s before the stop. The web logs show `getaddrinfo EAI_AGAIN api` (the
    name `api` cannot be resolved while its container is stopped). Two server-side lookups of the api, in `web/src/middleware.ts` (2 s
    timeout) and `web/src/app/layout.tsx` (3 s timeout), both catch the failure, so the page works but waits; those two timeouts adding up
    to about 5 s is the likely cause and was **not tested**.
  - *Root cause of the alert:* the web alert was a slowness alert: the page took as long as the probe allows, not an error.
  - *Recovery steps:* start the api container (`docker start`); the probes recovered on the next scrape.
  - *User path after recovery:* probes succeeded again from 20:44; the outside check at 21:14 (after the HTTPS run) returned app 200 and
    api `/health` ok.
  - *One improvement:* make the public page independent of a short api outage (skip the tenant lookup for the default host and lower the
    timeouts). It is an application change, so it is recorded as backlog item DEV-068 (#106) rather than done here. Separately, the
    page is slow even when healthy (3.2 s per probe), which the probe timeout left no room for.
- **HTTPS run, same day:** after the four DNS records pointed at the server (a first attempt had the old address, which failed the
  certificate check and used no certificate), all four names received Let's Encrypt certificates (so the weekly limit was not reached),
  nginx reloaded through the new flush step, both smoke tests passed again, and from outside: app 200, admin 307, api `/health` ok, Grafana
  login page 200 and its API 401 without a login, HTTP redirects to HTTPS, and ports 9090, 9093, 3100 and 3003 not reachable.
- **Confirmed by the owner afterwards (2026-11-29):** the alert emails (test, firing and resolved) arrived in the Gmail inbox, and the
  panels of both dashboards draw properly in a browser. Still true: one run on one day is not a track record, and Grafana's own screens
  were not used for the incident note (the same Loki and Prometheus data was read directly).
- **Teardown (2026-11-29, 22:01 to 22:03 UTC):** the instance has termination protection by design, so the first `terraform destroy` was
  refused (`OperationNotPermitted`). Following the runbook, `terraform apply -var termination_protection=false` then `terraform destroy`
  removed all 13 resources in about 1 min 17 s. Checked afterwards: Terraform state empty; no instance or Elastic IP in any region; 0 volumes,
  VPCs, security groups or key pairs in ap-south-1.

---

## Results: image build pipeline

Source: GitHub Actions, workflow `docker` (`gh run list --workflow docker`). Four images, amd64 and arm64 each.

+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| Run         | Started (UTC)  | Trigger           | Branch or tag           | Result    | Wall time | Note            |
+=============+================+===================+=========================+===========+===========+=================+
| 45194648939 | 2026-11-23     | push              | main                    | failure   | 5m12s     | First publish   |
|             | 14:28          |                   |                         |           |           | run. Cause not  |
|             |                |                   |                         |           |           | recorded        |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45196458513 | 2026-11-23     | push              | main                    | success   | 8m09s     | After the web   |
|             | 14:38          |                   |                         |           |           | build hang fix  |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45203116694 | 2026-11-23     | push              | main                    | success   | 2m26s     | Warm cache      |
|             | 15:15          |                   |                         |           |           |                 |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45223619672 | 2026-11-23     | push              | main                    | success   | 2m14s     | Warm cache      |
|             | 17:04          |                   |                         |           |           |                 |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45225632712 | 2026-11-23     | workflow_dispatch | main                    | success   | 3m03s     | Manual run      |
|             | 17:15          |                   |                         |           |           |                 |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45828811603 | 2026-11-26     | push              | main                    | failure   | 14m51s    | Web: font       |
|             | 13:24          |                   |                         |           |           | download failed |
|             |                |                   |                         |           |           | twice           |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45832497541 | 2026-11-26     | push              | main                    | success   | 20m38s    | First full      |
|             | 13:47          |                   |                         |           |           | build after the |
|             |                |                   |                         |           |           | font fix        |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45836387719 | 2026-11-26     | push              | v0.1.0                  | success   | 0m49s     | Release tag,    |
|             | 14:10          |                   |                         |           |           | cached layers   |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45894795647 | 2026-11-26     | push              | main                    | success   | 0m53s     | Deployment code |
|             | 20:58          |                   |                         |           |           | only            |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45898043755 | 2026-11-26     | pull_request      | fix/failing-tests       | success   | 14m21s    | Web changed, so |
|             | 21:25          |                   |                         |           |           | web rebuilt     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45899682249 | 2026-11-26     | pull_request      | fix/failing-tests       | success   | 12m16s    | Second commit   |
|             | 21:39          |                   |                         |           |           | on the PR       |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45903402670 | 2026-11-26     | push              | main                    | success   | 0m48s     | PR 2 merged     |
|             | 22:13          |                   |                         |           |           | (docs only)     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45903436651 | 2026-11-26     | push              | main                    | success   | 10m46s    | PR 1 merged     |
|             | 22:13          |                   |                         |           |           |                 |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45905069837 | 2026-11-26     | push              | main                    | success   | 0m43s     | PR 3 merged     |
|             | 22:29          |                   |                         |           |           | (docs only)     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45905096858 | 2026-11-26     | push              | main                    | success   | 0m42s     | PR 4 merged     |
|             | 22:29          |                   |                         |           |           | (docs only)     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45906307751 | 2026-11-26     | push              | main                    | success   | 0m44s     | PR 5 merged     |
|             | 22:40          |                   |                         |           |           | (docs only)     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45906726208 | 2026-11-26     | push              | main                    | success   | 0m43s     | PR 6 merged     |
|             | 22:44          |                   |                         |           |           | (docs only)     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45907602122 | 2026-11-26     | pull_request      | fix/admin-next-security | success   | 20m01s    | PR 7: admin and |
|             | 22:53          |                   |                         |           |           | web rebuilt     |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45911110797 | 2026-11-26     | push              | main                    | success   | 18m31s    | PR 7 merged     |
|             | 23:28          |                   |                         |           |           |                 |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45912504858 | 2026-11-26     | push              | main                    | success   | 21m56s    | PR 8 merged (CI |
|             | 23:42          |                   |                         |           |           | added)          |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45912585715 | 2026-11-26     | pull_request      | ci/demo-failing-test    | cancelled | 3m43s     | Demo PR 9:      |
|             | 23:43          |                   |                         |           |           | build cancelled |
|             |                |                   |                         |           |           | by us           |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45913239471 | 2026-11-26     | pull_request      | ci/gate-publishing      | success   | 0m43s     | PR 10: checks   |
|             | 23:50          |                   |                         |           |           | skipped on PRs  |
|             |                |                   |                         |           |           | by design       |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45913273491 | 2026-11-26     | workflow_dispatch | ci/demo-gate-blocks     | failure   | 2m49s     | Gate demo 1:    |
|             | 23:50          |                   |                         |           |           | planted test    |
|             |                |                   |                         |           |           | failed, build   |
|             |                |                   |                         |           |           | skipped         |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45913792055 | 2026-11-26     | pull_request      | ci/gate-publishing      | success   | 0m38s     | PR 10 after     |
|             | 23:56          |                   |                         |           |           | review fixes    |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45914041004 | 2026-11-26     | workflow_dispatch | ci/demo-gate-blocks-2   | failure   | 2m26s     | Gate demo 2     |
|             | 23:58          |                   |                         |           |           | (final gate):   |
|             |                |                   |                         |           |           | build skipped   |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45958900707 | 2026-11-27     | push              | main                    | success   | 3m22s     | PR 10 merged:   |
|             | 07:30          |                   |                         |           |           | first gated     |
|             |                |                   |                         |           |           | publish         |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+
| 45959817704 | 2026-11-27     | push              | v0.1.1                  | success   | 3m30s     | First gated     |
|             | 07:38          |                   |                         |           |           | tag: release    |
|             |                |                   |                         |           |           | v0.1.1          |
+-------------+----------------+-------------------+-------------------------+-----------+-----------+-----------------+

What this shows so far: of 27 runs, 22 succeeded, 4 failed and 1 was cancelled by us. Two failures were real build
failures (2026-11-23, cause not recorded; 2026-11-26, the font download in the web build). Two were the deliberate
gate demonstrations, where a planted failing test correctly blocked publishing. Build time swings from under a minute
to about 22 minutes depending on whether the web and admin images have to be rebuilt. Since 2026-11-27 every publish
first runs the `ci` checks, and a full tag release (checks plus cached builds) took 3m30s.

---

### Other measurements

+----------------+----------------+------------------------------------------------------------------------------------+
| Measurement    | Value          | Context                                                                            |
+================+================+====================================================================================+
| API tests,     | 19.5 s (90     | Run locally, then green in CI                                                      |
| throwaway      | files, 1,399   |                                                                                    |
| local Postgres | tests)         |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| API tests,     | about 99 s     | Earlier local run, 6 failing                                                       |
| hosted         | (1,393 tests)  |                                                                                    |
| Supabase       |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| `ci` workflow  | 9 (6 success,  | See below                                                                          |
| runs on pull   | 3 failure)     |                                                                                    |
| requests       |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| First Trivy    | 4 critical and | All had a fix; 0 after PR 7                                                        |
| scan of the    | 20 high        |                                                                                    |
| repository     |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Review         | 16 (9 fixed)   | See the review table below                                                         |
| findings       |                |                                                                                    |
| across 3 PRs   |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Cost of the    | about 228 ms   | `/health/ready` median 228 ms against `/health` 2 ms, measured on the server. Not  |
| readiness      |                | a per-query figure: it runs more than one check                                    |
| check          |                |                                                                                    |
| (database,     |                |                                                                                    |
| migrations and |                |                                                                                    |
| Redis checks,  |                |                                                                                    |
| Mumbai to      |                |                                                                                    |
| Paris)         |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Landing page,  | 252 ms median  | 30 requests, p95 281 ms                                                            |
| on the server  |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Landing page,  | about 1.7 s    | 293 ms to connect and 592 ms to finish TLS, 211 KB: mostly distance                |
| from a laptop  |                |                                                                                    |
| in Europe over |                |                                                                                    |
| HTTPS          |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Memory and CPU | 866 of 1834 MB | Swap unused, disk 18 % of 38 GB                                                    |
| at rest        | used, CPU near |                                                                                    |
|                | 0 %            |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+
| Light load     | 120 returned   | **Invalid as a capacity test:** the API's own rate limiter answered most requests  |
| (2026-11-28,   | 200 and 180    | (nginx limits only `/api/auth/`). Shows the limiter works. A real load test must   |
| laptop, 300    | returned 429   | stay under its threshold                                                           |
| requests at 10 |                |                                                                                    |
| parallel to    |                |                                                                                    |
| `/health`)     |                |                                                                                    |
+----------------+----------------+------------------------------------------------------------------------------------+

The 3 failed `ci` runs were all findings the check exists to find: Trivy on PR 8 before the admin fix, the admin
typecheck on PR 8 (`next typegen` on Next 15.3.3), and the planted failing test on demo PR 9.

## Failure and incident log

One entry per incident, in the order they were recorded. Add new ones as they happen, with the real time lost if you know it.
"Dates" are the day it happened. Exact times were not recorded.

1. **Pre-deployment QA found 6 bugs in the deployment code** (date not recorded)
   - Found by: static checks, nginx tested in Docker, a rollback simulation.
   - Causes: Ansible `validate` without `%s`; `smoke.sh` printed `000000`; `.env.previous` recorded the new
     release instead of the old; `no_log` hid smoke failures; the README referred to a missing section; the
     database pooler stalled with prepared statements.
   - Fix: each fixed before the first deploy (`prepare: false` in the api and worker clients).
   - Lesson: test the deployment code before paying for a server.
2. **Terraform state bucket name was wrong** (date not recorded)
   - Found by: the check returned 404 for `channelops-bi`.
   - Cause: a typo in the name, and an earlier "exists" echo was misleading.
   - Fix: corrected to `channelops-bucket-obi` and re-verified.
   - Lesson: check the thing itself, not an echo.
3. **Web image build failed in CI** (2026-11-26, run 45828811603)
   - Found by: the GitHub Actions run failed.
   - Cause: `next/font/google` timed out downloading fonts.
   - Fix: re-ran the job.
4. **Web image build failed again on the re-run** (2026-11-26, same run)
   - Cause: Google returned a response the font loader could not parse.
   - Fix: self-hosted the fonts (commit e1d0fb2). The next build passed.
   - Lesson: fix the cause after the second failure, not a third re-run. Builds should not depend on an
     outside service.
5. **`ansible-playbook` failed with `UNREACHABLE ... Operation timed out`** (2026-11-26)
   - Found by: the Ansible output, before any task ran.
   - Cause: intermittent SSH timeouts from the admin network. Suspected (a changing exit address), not proven.
   - Fix: retried, and it connected.
   - Lesson: one allowed IP is fragile on a shared network.
6. **A second `terraform apply` would have replaced the server** (2026-11-26)
   - Found by: `terraform plan` showed 1 to add, 1 to change, 1 to destroy.
   - Cause: `associate_public_ip_address` drift once the Elastic IP was attached.
   - Fix: `ignore_changes` in `main.tf`. The plan now reports no changes.
   - Lesson: always read the plan before applying, even for a "no-op" apply.
7. **Branding settings call returned the wrong response shape** (2026-11-26)
   - Found by: failing tests.
   - Cause: a public handler on the same path ran first and shadowed the organisation route.
   - Fix: moved the public route to `/api/public/branding` (PR 1), with a test on the route table.
   - Lesson: a mounting bug needs a test on the route table, not just on the handler.
8. **Local Docker went read-only mid-test** (2026-11-26)
   - Found by: Docker errors and a container that could not be removed.
   - Cause: a Docker Desktop filesystem fault on the machine.
   - Fix: restart Docker Desktop and remove the container.
   - Lesson: keep verification steps independent of a single local tool.
   - It recurred the next day ("Docker Desktop is unable to start") and interrupted a local scan again.
9. **A follow-up commit missed its pull request** (2026-11-27)
   - Found by: a warning when deleting the merged branch.
   - Cause: the commit was pushed after the PR had already merged, and the PR status was misread as having two
     commits.
   - Fix: cherry-picked into a new PR (PR 3).
   - Lesson: check the PR's commit list after every push.

10. **Trivy found four critical remote-code-execution advisories in the admin app** (2026-11-26)
    - Found by: the first Trivy scan, run while building the PR checks.
    - Cause: `admin` was pinned to exactly Next.js 15.3.3 (CVE-2025-55182 and three more), while `web` already ran
      15.5.28. The admin panel is internet-facing when deployed, and the `v0.1.0` admin image contained the
      vulnerable version while the demo server was up on 2026-11-26. I did not look for signs of misuse, and the
      server has since been destroyed.
    - Fix: upgraded to 15.5.28, refreshed `sharp` and overrode the `postcss` copy inside Next (PR 7). Release
      `v0.1.1` contains it.
    - Lesson: scan dependencies in CI from the start, and do not pin exact versions in a way that stops security
      patches from arriving.
11. **GitGuardian flagged a password in the CI workflow** (2026-11-26)
    - Found by: the GitGuardian check on PR 8 ("Generic Password").
    - Cause: I wrote the throwaway CI Postgres password into `ci.yml`. It protected nothing, but it was
      password-shaped.
    - Fix: the container now uses trust authentication and the auth secret is generated in each run. The branch
      was rewritten into one clean commit (force-pushed with a lease) so the scan could pass honestly.
    - Lesson: keep password-shaped strings out of the repository even for throwaway services.
12. **A step passed on my machine and failed in CI** (2026-11-26)
    - Found by: the `admin (typecheck)` job on PR 8.
    - Cause: I added `next typegen`, which only exists from Next 15.5. `admin` was still on 15.3.3 until PR 7
      merged. My local test used packages left over from another branch, so it did not match what CI installs.
    - Fix: merged `main` (with PR 7) into the branch.
    - Lesson: test with the same dependencies CI installs (a clean checkout and `npm ci`), not leftovers.
13. **A hand-typed image digest was wrong in an issue comment** (2026-11-27)
    - Found by: comparing the digests with the build log before relying on them.
    - Cause: I retyped a 64-character hash. The `main.yml` values were correct.
    - Fix: rebuilt the comment from the log and re-checked all four.
    - Lesson: never retype hashes. Copy them programmatically and verify them against the source.
14. **No capacity for the server type in the first availability zone** (2026-11-27)
    - Found by: `terraform apply` ran for 6 min 42 s without creating the server. A dry run passed, so it was not
      permissions or quota. CloudTrail (`RunInstances`) showed `Server.InsufficientInstanceCapacity` for `t4g.small`
      in `ap-south-1a`. Terraform retries this error instead of failing, which hid it.
    - Cause: AWS had no spare capacity for that instance type in that zone at that time.
    - Fix: the variable `availability_zone_index` (already in the code); `-var availability_zone_index=1` (`ap-south-1b`) worked in 30 s.
      The runbook now lists it.
    - Time lost: about 10 minutes, plus a first apply that I cancelled myself with a too-short `timeout`.
    - Lesson: when an apply hangs, read CloudTrail before cancelling. Have a second zone ready.
15. **`hosts.ini` held my own IP, not the server's** (2026-11-27)
    - Found by: Ansible `UNREACHABLE ... Operation timed out` to `8.29.231.22`, which was the address `checkip` printed
      for the operator. It was really the exit address of the VPN tunnel (see incident 17), not the laptop's own.
    - Cause: two different addresses are easy to mix up. `admin_cidr_blocks` is *your* IP (from `checkip`), and
      `ansible_host` is the *server's* IP (from `terraform output -raw ansible_inventory_line`).
    - Fix: copied the server IP from the Terraform output. The runbook and README now carry a warning.
    - Time lost: about 7 minutes.
    - Lesson: a timeout looks the same for a wrong address and for a firewall block, so check the address first.
      And `checkip` only tells the truth when no tunnel is on (incident 17).
16. **DNS took 70 minutes because of a 30-minute TTL** (2026-11-27)
    - Found by: `dig` showed the old address for `app` and `admin` while Namecheap's own nameserver already had the
      new one. The TTL on the new records was 1799 s.
    - Cause: the TTL was left on the default (Automatic) when the records were edited, and the edit was made
      about an hour after the IP was known.
    - Fix: wait for `dig` on all three names. Set the TTL to 1 minute before the demo and edit the records
      straight after `apply`.
    - Time lost: about 70 minutes, of which about 30 were the TTL.
    - Lesson: DNS is the longest wait in a manual deployment. This is the main case for automating it.
17. **A VPN client (a Cloudflare tunnel) broke SSH and HTTPS from the laptop** (2026-11-27)
    - Found by: SSH timed out to the right address, and `route get` showed the server's address going through
      `utun0` (a Cloudflare tunnel). Web checks from the laptop failed too.
    - Cause: the tunnel sent traffic out from `8.29.231.22` and interfered with it. With the tunnel off, the
      laptop's real address was `87.95.16.193`, which the firewall did not allow.
    - Fix: turned the tunnel off, then changed `admin_cidr_blocks` and applied (1 rule replaced, server untouched).
      Opening SSH to everyone was rejected.
    - Time lost: about 20 minutes.
    - Lesson: run `checkip` and `route get <server ip>` before recording. A VPN changes both the address and the path.
18. **Ansible is not idempotent on a second run** (2026-11-27)
    - Found by: the second run (12:38:47 to 12:40:53) ended `changed=5`. The target is `changed=0` (DEV-020).
    - Cause: the nginx role writes the HTTP-only config on every run and then the HTTPS config again, each time
      reloading nginx. `docker compose up` is hard-coded `changed_when: true`. So the site briefly has no HTTPS
      config on every run.
    - Fix: **done in PR 14 and proven in trial 2 (`changed=0`).** The HTTP-only config is written only when a certificate is missing, and the compose step reports
      `compose up` as changed only when it recreates something.
    - Lesson: "ok=43 failed=0" proves it works once. Only a second run proves it is safe to repeat.
19. **The recovery command failed without `sudo`** (2026-11-28)
    - Found by: failure test 1. `docker compose up -d` over SSH gave `permission denied` on `/opt/channelops/env/api.env`.
    - Cause: the per-service env files hold secrets and are root-only (mode 0700), so the deploy user cannot
      run Compose against them. The runbook did not say so.
    - Fix: use `sudo docker compose ...` on the host. Added to the runbook troubleshooting table.
    - Time lost: about 5 minutes of outage, most of it my own waiting loop hanging on the error.
    - Lesson: rehearse the recovery commands as the same user who would run them during an incident.
20. **A failed deploy left the host pointing at the bad release** (2026-11-28)
    - Found by: failure test 2. The pull failed correctly and nothing was replaced, but `/opt/channelops/.env` had
      already been rewritten to `v9.9.9`. The previous release is only in `.env.previous`.
    - Cause: the settings file is written before the pull, and nothing restores it when a later step fails.
    - Fix: in PR 16 (DEV-060): the pull moved inside the release block, and a failure before the start step restores
      `.env` from `.env.previous`. A failure at or after the start step leaves `.env` alone, because containers may
      already be replaced. Verified on a real server in trial 3 (failure test 2b): the settings were restored, the containers
      were untouched and the recovery command worked. Only the failure-before-start case was run on a real server; the
      failure-after-start case is covered by the localhost tests.
    - Lesson: a release that fails safely is not the same as one that leaves the host recoverable.
21. **The SSH host-key prompt timed out the first Ansible run** (2026-11-28)
    - Found by: trial 3. `UNREACHABLE ... Connection closed by <ip> port 22` right after "Are you sure you want to continue
      connecting?" had sat unanswered for about 3 minutes (12:12:28 to 12:15:23).
    - Cause (inferred, not tested): sshd drops a connection that has not logged in within its login grace time, which defaults to
      120 s, and the first connection to a new server needs a manual `yes`. The wait here was about 3 minutes, so the drop
      may have come earlier than the prompt was answered. It is a hidden manual step that nothing checked.
    - Fix: `preflight.sh after` now fails when the host key is not in `known_hosts` and prints the command to run (DEV-062,
      PR 23); the runbook says to accept the key first. The check was exercised by stub tests only; it has not yet been run
      against a live server with an unaccepted key.
    - Time lost: about 6 minutes (the failed attempt and the wait behind it).
    - Lesson: a connection that waits for a human is a time bomb. Every manual prompt in the path should be checked
      before the step that depends on it.

### Defects caught before they shipped

Most defects were found by a check, not by luck. Each row is a safety net doing its job.

+-----------------------+-----------------------------------------------------------+-------------------------------+
| Safety net            | What it caught                                            | Where it was fixed            |
+=======================+===========================================================+===============================+
| Failing tests         | The public branding route shadowed the organisation route | PR 1                          |
+-----------------------+-----------------------------------------------------------+-------------------------------+
| `terraform plan`      | A second apply would have replaced the server             | `main.tf` (deployment commit) |
+-----------------------+-----------------------------------------------------------+-------------------------------+
| Trivy                 | Four critical remote-code-execution advisories in admin   | PR 7                          |
+-----------------------+-----------------------------------------------------------+-------------------------------+
| GitGuardian           | A password-shaped string in the CI workflow               | PR 8 (rewritten)              |
+-----------------------+-----------------------------------------------------------+-------------------------------+
| CI typecheck          | `next typegen` used on a Next version without it          | PR 8                          |
+-----------------------+-----------------------------------------------------------+-------------------------------+
| The publish gate demo | Confirmed that a planted failing test stops publishing    | PR 10                         |
+-----------------------+-----------------------------------------------------------+-------------------------------+

Code review (`/code-review`, high effort) on three pull requests:

+--------------+----------+-------+------------------------------------------------------------------------------------+
| Pull request | Findings | Fixed | Other outcomes                                                                     |
+==============+==========+=======+====================================================================================+
| PR 1         | 4        | 2     | 1 accepted, 1 declined                                                             |
+--------------+----------+-------+------------------------------------------------------------------------------------+
| PR 8         | 7        | 3     | 2 deferred (DEV-055, DEV-056), 1 declined (disproved by the CI run), 1 already     |
|              |          |       | known                                                                              |
+--------------+----------+-------+------------------------------------------------------------------------------------+
| PR 10        | 5        | 4     | 1 handled in the documentation                                                     |
+--------------+----------+-------+------------------------------------------------------------------------------------+

Process data to keep adding: how long each incident took to notice and to fix, and whether a test would
have caught it.

---

## Retrospective

Complete after the recorded demo. Keep it short and specific.

- **What went well:** `TODO`
- **What cost the most time, and why:** `TODO`
- **What we would change in the process or the tooling:** `TODO`
- **What the numbers say, and what they cannot say (see Limitations):** `TODO`

---

## Evidence index

+------------------------------+---------------------------------------------------------------------------------------+
| Learning goal                | Evidence in this repo and backlog                                                     |
+==============================+=======================================================================================+
| LG1 Software engineering     | `deploy/DECISIONS.md`, `CLAUDE.md` rules, tests, review table above                   |
| discipline                   |                                                                                       |
+------------------------------+---------------------------------------------------------------------------------------+
| LG2 Planning and running     | Project board, DEV-007 risks, cost in `deploy/REFERENCE.md`, DEV-045 (closed as not   |
| projects                     | planned)                                                                              |
+------------------------------+---------------------------------------------------------------------------------------+
| LG3 Connected SDLC phases    | Issue, branch, PR, CI, tag, deploy, smoke test; `CONTRIBUTING.md`, PR template        |
+------------------------------+---------------------------------------------------------------------------------------+
| LG4 Methods and quality      | Acceptance criteria, `/code-review`, CI checks and publish gate (DEV-024, 025, 027)   |
| standards                    |                                                                                       |
+------------------------------+---------------------------------------------------------------------------------------+
| LG5 Learning from process    | This file: timings, pipeline table, failure log, retrospective                        |
| data                         |                                                                                       |
+------------------------------+---------------------------------------------------------------------------------------+
