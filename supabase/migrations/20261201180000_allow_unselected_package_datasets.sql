-- Allow an empty selectedVariables array; groups, members and datasets remain nonempty.
-- The existing registration RPC still enforces exact mapping membership and safe metadata.
create or replace function public.package_v05_canonical(j json, shape text)
returns text language plpgsql stable set search_path = '' as $$
declare
  keys text[];
  shapes text[];
  item json;
  child_shape text;
  scalar text;
  result text := '';
  n integer := 0;
  trim_chars constant text := pg_catalog.chr(9)||pg_catalog.chr(10)||pg_catalog.chr(11)||pg_catalog.chr(12)||pg_catalog.chr(13)||' '||pg_catalog.chr(160)||pg_catalog.chr(5760)||pg_catalog.chr(8192)||pg_catalog.chr(8193)||pg_catalog.chr(8194)||pg_catalog.chr(8195)||pg_catalog.chr(8196)||pg_catalog.chr(8197)||pg_catalog.chr(8198)||pg_catalog.chr(8199)||pg_catalog.chr(8200)||pg_catalog.chr(8201)||pg_catalog.chr(8202)||pg_catalog.chr(8232)||pg_catalog.chr(8233)||pg_catalog.chr(8239)||pg_catalog.chr(8287)||pg_catalog.chr(12288)||pg_catalog.chr(65279);
begin
  case shape
    when 'receipt' then keys := array['schemaVersion','receiptType','transformationId','createdAt','manifest','manifestSha256','sealedMapping']; shapes := array['version','receipt_type','uuid','timestamp','manifest','hash','sealed'];
    when 'manifest' then keys := array['datasets','mappingGroups']; shapes := array['datasets','groups'];
    when 'dataset' then keys := array['datasetId','format','rowCount','columnCount','selectedVariables','source','blinded']; shapes := array['nonblank','format','positive','positive','variables','source','blinded'];
    when 'variable' then keys := array['id','name']; shapes := array['nonblank','nonblank'];
    when 'source' then keys := array['sha256','byteLength']; shapes := array['hash','positive'];
    when 'blinded' then keys := array['filename','sha256','byteLength']; shapes := array['filename','hash','positive'];
    when 'group' then keys := array['groupId','members','categoryCount']; shapes := array['nonblank','members','categories'];
    when 'member' then keys := array['datasetId','variableId']; shapes := array['nonblank','nonblank'];
    when 'sealed' then keys := array['algorithm','aadScheme','ivHex','ciphertextHex']; shapes := array['algorithm','aad','iv','ciphertext'];
    when 'datasets' then child_shape := 'dataset';
    when 'variables' then child_shape := 'variable';
    when 'groups' then child_shape := 'group';
    when 'members' then child_shape := 'member';
    else null;
  end case;
  if keys is not null then
    if pg_catalog.json_typeof(j) is distinct from 'object' then raise exception 'Invalid package % object.', shape; end if;
    if (select count(*) from pg_catalog.json_each(j)) <> pg_catalog.cardinality(keys) then raise exception 'Invalid package % keys.', shape; end if;
    for i in 1..pg_catalog.cardinality(keys) loop
      item := j->(keys[i]);
      if item is null then raise exception 'Missing package % key.', shape; end if;
      if i > 1 then result := result || ','; end if;
      result := result || pg_catalog.to_json(keys[i])::text || ':' || public.package_v05_canonical(item,shapes[i]);
    end loop;
    return '{' || result || '}';
  end if;
  if child_shape is not null then
    if pg_catalog.json_typeof(j) is distinct from 'array' then raise exception 'Invalid package % array.', shape; end if;
    if (shape <> 'variables' and pg_catalog.json_array_length(j) < 1) or (shape = 'datasets' and pg_catalog.json_array_length(j) > 20) then raise exception 'Invalid package % count.', shape; end if;
    for item in select value from pg_catalog.json_array_elements(j) loop
      if n > 0 then result := result || ','; end if;
      result := result || public.package_v05_canonical(item,child_shape);
      n := n + 1;
    end loop;
    return '[' || result || ']';
  end if;
  scalar := j #>> '{}';
  if shape in ('positive','categories') then
    if pg_catalog.json_typeof(j) is distinct from 'number' or scalar !~ '^[0-9]+$' then raise exception 'Invalid package integer.'; end if;
    if scalar::numeric > 9007199254740991 or scalar::numeric < (case when shape = 'categories' then 2 else 1 end) then raise exception 'Invalid package integer range.'; end if;
    return scalar;
  end if;
  if pg_catalog.json_typeof(j) is distinct from 'string' or pg_catalog.btrim(scalar,trim_chars) = '' then raise exception 'Invalid package % string.', shape; end if;
  if not (case shape
    when 'nonblank' then true
    when 'version' then scalar = '0.5'
    when 'receipt_type' then scalar = 'blinding_package'
    when 'uuid' then scalar = (scalar::uuid)::text
    when 'timestamp' then scalar ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' and pg_catalog.to_char(scalar::timestamptz at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') = scalar
    when 'format' then scalar in ('csv','tsv','xlsx')
    when 'filename' then pg_catalog.char_length(scalar) <= 160 and scalar ~ '^[A-Za-z0-9][A-Za-z0-9._ -]*[.](csv|tsv|xlsx)$' and pg_catalog.strpos(scalar,'..') = 0
    when 'hash' then scalar ~ '^[0-9a-f]{64}$'
    when 'algorithm' then scalar = 'AES-GCM'
    when 'aad' then scalar = 'blindstats_package_mapping_aad_v1'
    when 'iv' then scalar ~ '^[0-9a-f]{24}$'
    when 'ciphertext' then scalar ~ '^[0-9a-f]+$' and pg_catalog.char_length(scalar) >= 32 and pg_catalog.mod(pg_catalog.char_length(scalar),2) = 0
    else false end) then raise exception 'Invalid package % value.', shape; end if;
  return pg_catalog.to_json(scalar)::text;
end;
$$;
revoke all on function public.package_v05_canonical(json,text) from public,anon,authenticated;

