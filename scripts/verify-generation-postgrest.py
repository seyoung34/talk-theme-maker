"""Local-only PostgREST RLS test, without reading application keys or env files.

Creates an isolated PostgREST sidecar with an ephemeral DB login and a test-only
pre-request identity function. Does not modify the existing gateway/auth service.
"""
import json
import secrets
import subprocess
import time
import urllib.error
import urllib.request


def run(args, source=None):
    result = subprocess.run(args, input=source, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError("Local verification command failed (details suppressed)")
    return result.stdout.strip()


def sql(source):
    return run(["docker", "exec", "-i", "supabase_db_kakaotalk-theme-maker", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], source)


def request(path, user=None, body=None):
    headers = {"Content-Type": "application/json"}
    if user:
        headers["x-test-user"] = user
    req = urllib.request.Request("http://127.0.0.1:54329/" + path, headers=headers,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            return res.status, json.loads(res.read() or "null")
    except urllib.error.HTTPError as error:
        return error.code, None


owner = "33333333-3333-4333-8333-333333333333"
other = "44444444-4444-4444-8444-444444444444"
password = secrets.token_hex(24)
try:
    sql(f"""
create role generation_rls_test login noinherit password '{password}';
grant authenticated to generation_rls_test;
create function public.generation_rls_test_identity() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(current_setting('request.headers',true)::jsonb->>'x-test-user',''),true);
end; $$;
insert into auth.users(id) values ('{owner}'),('{other}');
insert into public.generation_jobs(id,user_id,kind,credit_cost) values (gen_random_uuid(),'{owner}','generate',0);
""")
    run(["docker", "run", "--rm", "-d", "--name", "generation-rls-test",
         "--network", "supabase_network_kakaotalk-theme-maker", "-p", "127.0.0.1:54329:3000",
         "-e", f"PGRST_DB_URI=postgresql://generation_rls_test:{password}@supabase_db_kakaotalk-theme-maker:5432/postgres",
         "-e", "PGRST_DB_ANON_ROLE=authenticated", "-e", "PGRST_DB_SCHEMAS=public",
         "-e", "PGRST_DB_PRE_REQUEST=public.generation_rls_test_identity",
         "public.ecr.aws/supabase/postgrest:v14.14"])
    for attempt in range(30):
        try:
            status, rows = request("generation_jobs?select=id", owner)
            if status == 200:
                break
            time.sleep(1)
        except (OSError, urllib.error.URLError):
            time.sleep(1)
    assert status == 200 and len(rows) == 1, f"owner SELECT failed (HTTP {status})"
    assert request("generation_jobs?select=id", other) == (200, []), "cross-owner RLS failed"
    assert request("generation_jobs?select=id") == (200, []), "missing identity RLS failed"
    assert request("generation_jobs", owner, {"user_id": owner, "kind": "generate", "credit_cost": 0})[0] in (401, 403), "write grant exposed"
    assert request("rpc/reserve_generation_credit", owner, {"p_user_id": owner, "p_request_id": owner, "p_kind": "generate"})[0] in (401, 403, 404), "RPC execute exposed"
    print("PostgREST: owner SELECT, cross-owner isolation, missing identity, write denial and RPC denial passed")
finally:
    subprocess.run(["docker", "rm", "-f", "generation-rls-test"], capture_output=True)
    sql(f"""
delete from auth.users where id in ('{owner}','{other}');
drop function if exists public.generation_rls_test_identity();
drop role if exists generation_rls_test;
""")
