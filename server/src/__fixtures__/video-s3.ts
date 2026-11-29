import { createHash } from 'node:crypto';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';

const xml = new XMLBuilder();
const parse = new XMLParser({ parseTagValue: false });
const response = (body: object, status = 200) =>
  new Response(xml.build(body), { status, headers: { 'content-type': 'application/xml' } });
const missing = () => response({ Error: { Code: 'NoSuchUpload' } }, 404);
const precondition = () => response({ Error: { Code: 'PreconditionFailed' } }, 412);
const quote = (etag: string) => '"' + etag + '"';

export function videoS3(bucket: R2Bucket, name: string) {
  const pending = new Map<
    string,
    {
      upload: R2MultipartUpload;
      part?: { uploaded: R2UploadedPart; size: number; etag: string };
    }
  >();
  const bucketPath = '/' + name + '/';

  return async (url: URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const key = decodeURIComponent(url.pathname).slice(bucketPath.length);
    const query = url.searchParams;
    if (method === 'POST' && query.has('uploads')) {
      const upload = await bucket.createMultipartUpload(key);
      pending.set(key, { upload });
      return response({ InitiateMultipartUploadResult: { UploadId: upload.uploadId } });
    }
    if (method === 'GET' && query.has('uploads')) {
      const prefix = query.get('prefix') ?? '';
      const marker = query.get('key-marker') ?? '';
      const matches = [...pending.keys()].filter((k) => k.startsWith(prefix) && k > marker).sort();
      const limit = Number(query.get('max-uploads') ?? 1000);
      const keys = matches.slice(0, limit);
      return response({
        ListMultipartUploadsResult: {
          Upload: keys.map((Key) => ({ Key, UploadId: pending.get(Key)?.upload.uploadId })),
          IsTruncated: String(matches.length > limit),
          ...(matches.length > limit ? { NextKeyMarker: keys.at(-1) } : {}),
        },
      });
    }
    if (method === 'PUT' && !query.has('uploadId')) {
      const headers = new Headers(init?.headers);
      const sourceKey = decodeURIComponent(headers.get('x-amz-copy-source') ?? '').slice(
        bucketPath.length,
      );
      const source = await bucket.get(sourceKey);
      if (!source) return response({ Error: { Code: 'NoSuchKey' } }, 404);
      if (source.httpEtag !== headers.get('x-amz-copy-source-if-match')) return precondition();
      const copied = await bucket.put(key, await source.arrayBuffer());
      return copied ? response({ CopyObjectResult: { ETag: copied.httpEtag } }) : precondition();
    }
    const slot = pending.get(key);
    if (method === 'DELETE') {
      if (slot && query.get('uploadId') === slot.upload.uploadId) {
        await slot.upload.abort();
        pending.delete(key);
      }
      return new Response(null, { status: 204 });
    }
    if (!slot || query.get('uploadId') !== slot.upload.uploadId) return missing();
    if (method === 'PUT' && init?.body && query.get('partNumber') === '1') {
      const body = await new Response(init.body).arrayBuffer();
      const uploaded = await slot.upload.uploadPart(1, body);
      const etag = quote(createHash('md5').update(new Uint8Array(body)).digest('hex'));
      slot.part = { uploaded, size: body.byteLength, etag };
      return new Response(null, { headers: { etag } });
    }
    if (method === 'GET') {
      return response({
        ListPartsResult: {
          IsTruncated: 'false',
          ...(slot.part
            ? {
                Part: { PartNumber: 1, ETag: slot.part.etag, Size: slot.part.size },
              }
            : {}),
        },
      });
    }
    if (method === 'POST' && slot.part && typeof init?.body === 'string') {
      const {
        CompleteMultipartUpload: { Part },
      } = parse.parse(init.body);
      if (Part.ETag !== slot.part.etag) return response({ Error: { Code: 'InvalidPart' } }, 400);
      if (await bucket.head(key)) return precondition();
      const completed = await slot.upload.complete([slot.part.uploaded]);
      pending.delete(key);
      return response({ CompleteMultipartUploadResult: { ETag: completed.httpEtag } });
    }
    throw new Error('unexpected multipart request');
  };
}
