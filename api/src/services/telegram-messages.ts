const ADD_A_GROUP_STEPS =
  'In ChannelOps, open Integrations → Platforms and choose Add a group on the Telegram card. Pick an audience and press Get the link. Copy the message it shows you, which ends with a code, and send all of it in this group.';

export const BOT_ADDED_MESSAGE = `The ChannelOps bot is here. If you added it with the link from ChannelOps, this group links in a few seconds. If not, link it by hand. ${ADD_A_GROUP_STEPS}`;

export const NOT_LINKED_MESSAGE = `This group is not linked yet. ${ADD_A_GROUP_STEPS} Sending just the command without a code does not work.`;

export const OLD_INVITE_MESSAGE = 'Open ChannelOps and start the invite again so you can pick an audience.';
