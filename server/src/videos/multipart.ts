import { AwsV4Signer } from 'aws4fetch';
import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';

import type { Bindings } from '../env';

const xml = new XMLParser({
  parseTagValue: false,
  isArray: (name) => name === 'Upload' || name === 'Part',
});

const pathOf = (key: string) => key.split('/').map(encodeURIComponent).join('/');

function signer(
  env: Bindings,
  key: string,
  method: string,
  query: Record<string, string>,
  headers?: HeadersInit,
  body?: string,
  signQuery = false,
) {
  const path = key ? '/' + pathOf(key) : '';
  const url = new URL(env.R2_ENDPOINT + '/' + env.VIDEOS_BUCKET_NAME + path);
  url.search = new URLSearchParams(query).toString();
  return new AwsV4Signer({
    url: url.toString(),
    method,
    headers,
    body,
    service: 's3',
    region: 'auto',
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    allHeaders: true,
    signQuery,
  });
}

async function s3(
  env: Bindings,
  method: string,
  key: string,
  query: Record<string, string>,
  headers?: HeadersInit,
  body?: string,
  timeout = 15_000,
): Promise<unknown> {
  const request = await signer(env, key, method, query, headers, body).sign();
  const response = await fetch(request.url, {
    method,
    headers: request.headers,
    body,
    signal: AbortSignal.timeout(timeout),
  });
  const result = xml.parse(await response.text());
  const code = z.object({ Error: z.object({ Code: z.string() }) }).safeParse(result);
  if (code.success) {
    if (
      ['NoSuchUpload', 'NoSuchKey', 'InvalidPart', 'PreconditionFailed'].includes(
        code.data.Error.Code,
      )
    ) {
      return null;
    }
    throw new Error(`R2 ${method}: ${code.data.Error.Code}`);
  }
  if (!response.ok) throw new Error(`R2 ${method}: ${response.status}`);
  return result;
}

export async function partUrl(env: Bindings, key: string, size: number) {
  const created = z
    .object({ InitiateMultipartUploadResult: z.object({ UploadId: z.string().min(1) }) })
    .parse(await s3(env, 'POST', key, { uploads: '' }));
  const { UploadId } = created.InitiateMultipartUploadResult;
  const request = await signer(
    env,
    key,
    'PUT',
    { uploadId: UploadId, partNumber: '1', 'X-Amz-Expires': '3600' },
    { 'content-length': String(size) },
    undefined,
    true,
  ).sign();
  return request.url.toString();
}

const listing = z.object({
  ListMultipartUploadsResult: z.object({
    Upload: z.array(z.object({ Key: z.string(), UploadId: z.string() })).default([]),
    IsTruncated: z.enum(['true', 'false']),
    NextKeyMarker: z.string().optional(),
  }),
});

export async function multipartPage(env: Bindings, prefix: string, after = '', limit = 1000) {
  const query = {
    uploads: '',
    prefix,
    'max-uploads': String(limit),
    ...(after ? { 'key-marker': after } : {}),
  };
  const result = listing.parse(await s3(env, 'GET', '', query)).ListMultipartUploadsResult;
  const next = result.IsTruncated === 'true' ? result.NextKeyMarker : '';
  if (next === undefined || (next && next <= after) || (result.IsTruncated === 'true' && !next)) {
    throw new Error('R2 multipart listing did not advance');
  }
  return {
    uploads: result.Upload.map(({ Key, UploadId }) => ({ key: Key, uploadId: UploadId })),
    next,
  };
}

export type Multipart = Awaited<ReturnType<typeof multipartPage>>['uploads'][number];

const parts = z.object({
  ListPartsResult: z.object({
    Part: z
      .array(
        z.object({
          PartNumber: z.string(),
          ETag: z.string().regex(/^"[0-9a-f]{32}"$/i),
          Size: z.coerce.number().int().nonnegative(),
        }),
      )
      .default([]),
    IsTruncated: z.literal('false'),
  }),
});

export async function finishPart(env: Bindings, upload: Multipart, mostBytes: number) {
  const query = { uploadId: upload.uploadId };
  const found = await s3(env, 'GET', upload.key, { ...query, 'max-parts': '2' });
  if (found !== null) {
    const { Part } = parts.parse(found).ListPartsResult;
    if (Part.length === 0) return null;
    const [part] = Part;
    if (Part.length !== 1 || part.PartNumber !== '1' || part.Size <= 0 || part.Size > mostBytes)
      return 'tooBig';
    await s3(
      env,
      'POST',
      upload.key,
      query,
      { 'if-none-match': '*', 'content-type': 'application/xml' },
      `<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>${part.ETag}</ETag></Part></CompleteMultipartUpload>`,
    );
  }
  return env.VIDEOS.head(upload.key);
}

export async function abortUpload(env: Bindings, { key, uploadId }: Multipart) {
  await s3(env, 'DELETE', key, { uploadId }, undefined, undefined, 5_000);
}

export async function copyLegacyVideo(env: Bindings, source: R2Object, target: string) {
  await s3(
    env,
    'PUT',
    target,
    {},
    {
      'x-amz-copy-source': '/' + env.VIDEOS_BUCKET_NAME + '/' + pathOf(source.key),
      'x-amz-copy-source-if-match': source.httpEtag,
      'cf-copy-destination-if-none-match': '*',
    },
    undefined,
    35_000,
  );
  return env.VIDEOS.head(target);
}
