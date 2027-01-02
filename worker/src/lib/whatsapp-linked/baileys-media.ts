import {
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  proto,
  type AnyMediaMessageContent,
  type WAMediaUploadFunction,
} from '@whiskeysockets/baileys';
import type { MediaAudience, MediaFile } from './engine.js';
import { thumbnailOf } from './thumbnail.js';

/** The part of the library's socket that media needs, so tests can stand in for it. */
export interface MediaSocket {
  user?: { id: string } | undefined;
  waUploadToServer: WAMediaUploadFunction;
  relayMessage(jid: string, message: proto.IMessage, options: { messageId?: string }): Promise<string>;
}

const PLACEHOLDER_JID: Record<MediaAudience, string> = {
  group: '0@g.us',
  channel: '0@newsletter',
};

const BUILDERS: Record<MediaFile['kind'], (file: MediaFile, thumb: string | undefined) => AnyMediaMessageContent> = {
  image: (f, jpegThumbnail) => ({ image: f.data, mimetype: f.mimeType, ...(jpegThumbnail ? { jpegThumbnail } : {}) }),
  video: (f, jpegThumbnail) => ({ video: f.data, mimetype: f.mimeType, ...(jpegThumbnail ? { jpegThumbnail } : {}) }),
  voice: (f) => ({ audio: f.data, mimetype: 'audio/ogg; codecs=opus', ptt: true }),
  audio: (f) => ({ audio: f.data, mimetype: f.mimeType, ptt: false }),
  document: (f) => ({ document: f.data, mimetype: f.mimeType, fileName: f.name }),
};

async function contentOf(file: MediaFile): Promise<AnyMediaMessageContent> {
  const picture = file.kind === 'image' || file.kind === 'video';
  const thumb = picture ? await thumbnailOf(file.data, file.kind as 'image' | 'video') : null;
  return BUILDERS[file.kind](file, thumb?.toString('base64'));
}

/** Uploads the file once and returns what is needed to send it again to any target of the same kind, as text. */
export async function prepareOnSocket(socket: MediaSocket, file: MediaFile, audience: MediaAudience): Promise<string> {
  const message = await prepareWAMessageMedia(await contentOf(file), {
    upload: socket.waUploadToServer,
    jid: PLACEHOLDER_JID[audience],
  });
  return Buffer.from(proto.Message.encode(message).finish()).toString('base64');
}

/** Sends an already uploaded file to one target, with a caption when the kind takes one. */
export async function relayPrepared(
  socket: MediaSocket,
  msg: { jid: string; media: string; caption?: string | undefined },
): Promise<string | undefined> {
  const message = proto.Message.decode(Buffer.from(msg.media, 'base64'));
  const inner = message.imageMessage ?? message.videoMessage ?? message.documentMessage;
  if (msg.caption && inner) inner.caption = msg.caption;
  const full = generateWAMessageFromContent(msg.jid, message, { userJid: socket.user?.id ?? '' });
  const messageId = full.key.id ?? undefined;
  await socket.relayMessage(msg.jid, full.message ?? message, messageId ? { messageId } : {});
  return messageId;
}
