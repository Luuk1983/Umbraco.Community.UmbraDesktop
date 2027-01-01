/**
 * Two versions of one page as a real site answered them, on Umbraco 17.7.1 (design §10): the older one
 * from `GET document-version/{id}`, the newer from `GET document/{id}`. In two languages, with a Block
 * List, a Block Grid and a rich text with a block in it.
 *
 * Captured rather than written by hand, because what the server adds (`$type`, empty `contentUdi`s,
 * the editor alias on every value) is what a comparison trips over.
 */

/** The keys of the blocks in it, by what they are. */
export const CAPTURED_KEYS = {
  "loved": "8e852ec0-9e1a-4407-b67f-beb64809d896",
  "second": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
  "third": "96cb88a5-a5d9-4c20-9674-9f9047a153b7",
  "grid": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
  "gridAdded": "e12173d3-5030-4bb2-a17f-23e69b6597de",
  "rich": "0d8953f9-1376-42c0-8a1b-9864dd449281",
  "quoteType": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc"
};

/** The older version. The version endpoint gives no template. */
export const CAPTURED_OLD = {
  "documentType": {
    "id": "2be5cd14-8919-47e8-a46b-91ee5cea39a6",
    "icon": "icon-document",
    "collection": null
  },
  "values": [
    {
      "editorAlias": "Umbraco.TextBox",
      "culture": "en-US",
      "segment": null,
      "alias": "title",
      "value": "Summer sale"
    },
    {
      "editorAlias": "Umbraco.TextBox",
      "culture": "nl-NL",
      "segment": null,
      "alias": "title",
      "value": "Zomer uitverkoop"
    },
    {
      "editorAlias": "Umbraco.TextArea",
      "culture": "en-US",
      "segment": null,
      "alias": "intro",
      "value": "Starts on Friday."
    },
    {
      "editorAlias": "Umbraco.TextArea",
      "culture": "nl-NL",
      "segment": null,
      "alias": "intro",
      "value": "Begint maandag."
    },
    {
      "editorAlias": "Umbraco.RichText",
      "culture": "en-US",
      "segment": null,
      "alias": "body",
      "value": {
        "markup": "<p>Old <strong>rich</strong> text</p><umb-rte-block data-content-key=\"0d8953f9-1376-42c0-8a1b-9864dd449281\"></umb-rte-block>",
        "blocks": {
          "layout": {
            "Umbraco.RichText": [
              {
                "$type": "RichTextBlockLayoutItem",
                "contentUdi": null,
                "settingsUdi": null,
                "contentKey": "0d8953f9-1376-42c0-8a1b-9864dd449281",
                "settingsKey": null
              }
            ]
          },
          "contentData": [
            {
              "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
              "key": "0d8953f9-1376-42c0-8a1b-9864dd449281",
              "values": [
                {
                  "editorAlias": "Umbraco.TextBox",
                  "culture": null,
                  "segment": null,
                  "alias": "quote",
                  "value": "old in rte"
                },
                {
                  "editorAlias": "Umbraco.TextBox",
                  "culture": null,
                  "segment": null,
                  "alias": "by",
                  "value": "Anna"
                }
              ]
            }
          ],
          "settingsData": [],
          "expose": [
            {
              "contentKey": "0d8953f9-1376-42c0-8a1b-9864dd449281",
              "culture": null,
              "segment": null
            }
          ]
        }
      }
    },
    {
      "editorAlias": "Umbraco.RichText",
      "culture": "nl-NL",
      "segment": null,
      "alias": "body",
      "value": {
        "markup": "<p>Nederlands</p>",
        "blocks": {
          "layout": {},
          "contentData": [],
          "settingsData": [],
          "expose": []
        }
      }
    },
    {
      "editorAlias": "Umbraco.MediaPicker3",
      "culture": null,
      "segment": null,
      "alias": "image",
      "value": [
        {
          "key": "86cbb9fa-8005-4b14-9628-f4c6c7dc4868",
          "mediaKey": "abe13eeb-3216-4420-8f75-a231e5ebdc3c",
          "mediaTypeAlias": "Image",
          "crops": [],
          "focalPoint": null
        }
      ]
    },
    {
      "editorAlias": "Umbraco.BlockList",
      "culture": null,
      "segment": null,
      "alias": "blocks",
      "value": {
        "layout": {
          "Umbraco.BlockList": [
            {
              "$type": "BlockListLayoutItem",
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "8e852ec0-9e1a-4407-b67f-beb64809d896",
              "settingsKey": null
            },
            {
              "$type": "BlockListLayoutItem",
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
              "settingsKey": null
            }
          ]
        },
        "contentData": [
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "8e852ec0-9e1a-4407-b67f-beb64809d896",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "We love this shop"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          },
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "Second"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          }
        ],
        "settingsData": [],
        "expose": [
          {
            "contentKey": "8e852ec0-9e1a-4407-b67f-beb64809d896",
            "culture": null,
            "segment": null
          },
          {
            "contentKey": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
            "culture": null,
            "segment": null
          }
        ]
      }
    },
    {
      "editorAlias": "Umbraco.BlockGrid",
      "culture": null,
      "segment": null,
      "alias": "grid",
      "value": {
        "layout": {
          "Umbraco.BlockGrid": [
            {
              "$type": "BlockGridLayoutItem",
              "columnSpan": 12,
              "rowSpan": 1,
              "areas": [],
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
              "settingsKey": null
            }
          ]
        },
        "contentData": [
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "grid old"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          }
        ],
        "settingsData": [],
        "expose": [
          {
            "contentKey": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
            "culture": null,
            "segment": null
          }
        ]
      }
    },
    {
      "editorAlias": "Umbraco.Tags",
      "culture": null,
      "segment": null,
      "alias": "tags",
      "value": [
        "summer",
        "beach"
      ]
    },
    {
      "editorAlias": "Umbraco.TrueFalse",
      "culture": null,
      "segment": null,
      "alias": "toggle",
      "value": false
    },
    {
      "editorAlias": "Umbraco.DateTime",
      "culture": null,
      "segment": null,
      "alias": "date",
      "value": "2026-12-01 10:00:00"
    },
    {
      "editorAlias": "Umbraco.Integer",
      "culture": null,
      "segment": null,
      "alias": "number",
      "value": 5
    },
    {
      "editorAlias": "Umbraco.MultiUrlPicker",
      "culture": null,
      "segment": null,
      "alias": "link",
      "value": [
        {
          "icon": "icon-link",
          "name": "Old link",
          "published": true,
          "queryString": null,
          "target": null,
          "trashed": false,
          "type": "external",
          "unique": null,
          "url": "https://example.com/old",
          "culture": null
        }
      ]
    }
  ],
  "variants": [
    {
      "state": "PublishedPendingChanges",
      "publishDate": "2026-12-29T14:02:30.627+00:00",
      "scheduledPublishDate": null,
      "scheduledUnpublishDate": null,
      "id": "00000000-0000-0000-0000-000000000000",
      "flags": [],
      "createDate": "2026-12-29T14:02:29.083+00:00",
      "updateDate": "2026-12-29T14:02:30.277+00:00",
      "culture": "en-US",
      "segment": null,
      "name": "Compare old"
    },
    {
      "state": "Published",
      "publishDate": "2026-12-29T14:02:30.627+00:00",
      "scheduledPublishDate": null,
      "scheduledUnpublishDate": null,
      "id": "00000000-0000-0000-0000-000000000000",
      "flags": [],
      "createDate": "2026-12-29T14:02:29.083+00:00",
      "updateDate": "2026-12-29T14:02:30.277+00:00",
      "culture": "nl-NL",
      "segment": null,
      "name": "Vergelijk"
    }
  ]
};

/** What the page holds now. */
export const CAPTURED_NOW = {
  "documentType": {
    "id": "2be5cd14-8919-47e8-a46b-91ee5cea39a6",
    "icon": "icon-document",
    "collection": null
  },
  "template": null,
  "values": [
    {
      "editorAlias": "Umbraco.TextBox",
      "culture": "en-US",
      "segment": null,
      "alias": "title",
      "value": "Summer deals for everyone"
    },
    {
      "editorAlias": "Umbraco.TextBox",
      "culture": "nl-NL",
      "segment": null,
      "alias": "title",
      "value": "Zomerdeals"
    },
    {
      "editorAlias": "Umbraco.TextArea",
      "culture": "en-US",
      "segment": null,
      "alias": "intro",
      "value": "Starts on Monday, until July."
    },
    {
      "editorAlias": "Umbraco.TextArea",
      "culture": "nl-NL",
      "segment": null,
      "alias": "intro",
      "value": "Begint maandag."
    },
    {
      "editorAlias": "Umbraco.RichText",
      "culture": "en-US",
      "segment": null,
      "alias": "body",
      "value": {
        "markup": "<p>New rich text, longer</p><umb-rte-block data-content-key=\"0d8953f9-1376-42c0-8a1b-9864dd449281\"></umb-rte-block>",
        "blocks": {
          "layout": {
            "Umbraco.RichText": [
              {
                "$type": "RichTextBlockLayoutItem",
                "contentUdi": null,
                "settingsUdi": null,
                "contentKey": "0d8953f9-1376-42c0-8a1b-9864dd449281",
                "settingsKey": null
              }
            ]
          },
          "contentData": [
            {
              "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
              "key": "0d8953f9-1376-42c0-8a1b-9864dd449281",
              "values": [
                {
                  "editorAlias": "Umbraco.TextBox",
                  "culture": null,
                  "segment": null,
                  "alias": "quote",
                  "value": "new in rte"
                },
                {
                  "editorAlias": "Umbraco.TextBox",
                  "culture": null,
                  "segment": null,
                  "alias": "by",
                  "value": "Anna"
                }
              ]
            }
          ],
          "settingsData": [],
          "expose": [
            {
              "contentKey": "0d8953f9-1376-42c0-8a1b-9864dd449281",
              "culture": null,
              "segment": null
            }
          ]
        }
      }
    },
    {
      "editorAlias": "Umbraco.RichText",
      "culture": "nl-NL",
      "segment": null,
      "alias": "body",
      "value": {
        "markup": "<p>Nederlands</p>",
        "blocks": {
          "layout": {},
          "contentData": [],
          "settingsData": [],
          "expose": []
        }
      }
    },
    {
      "editorAlias": "Umbraco.MediaPicker3",
      "culture": null,
      "segment": null,
      "alias": "image",
      "value": [
        {
          "key": "9551ead9-ca64-44ec-b00f-494d4c6c4fd9",
          "mediaKey": "35f62d9e-6ca9-4dd6-80f1-25efecf2e93f",
          "mediaTypeAlias": "Image",
          "crops": [],
          "focalPoint": null
        }
      ]
    },
    {
      "editorAlias": "Umbraco.BlockList",
      "culture": null,
      "segment": null,
      "alias": "blocks",
      "value": {
        "layout": {
          "Umbraco.BlockList": [
            {
              "$type": "BlockListLayoutItem",
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
              "settingsKey": null
            },
            {
              "$type": "BlockListLayoutItem",
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "8e852ec0-9e1a-4407-b67f-beb64809d896",
              "settingsKey": null
            },
            {
              "$type": "BlockListLayoutItem",
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "96cb88a5-a5d9-4c20-9674-9f9047a153b7",
              "settingsKey": null
            }
          ]
        },
        "contentData": [
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "Second"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          },
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "8e852ec0-9e1a-4407-b67f-beb64809d896",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "I love this shop"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          },
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "96cb88a5-a5d9-4c20-9674-9f9047a153b7",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "Third"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          }
        ],
        "settingsData": [],
        "expose": [
          {
            "contentKey": "9f6ab10e-0307-4490-9ed8-9db913e830ff",
            "culture": null,
            "segment": null
          },
          {
            "contentKey": "8e852ec0-9e1a-4407-b67f-beb64809d896",
            "culture": null,
            "segment": null
          },
          {
            "contentKey": "96cb88a5-a5d9-4c20-9674-9f9047a153b7",
            "culture": null,
            "segment": null
          }
        ]
      }
    },
    {
      "editorAlias": "Umbraco.BlockGrid",
      "culture": null,
      "segment": null,
      "alias": "grid",
      "value": {
        "layout": {
          "Umbraco.BlockGrid": [
            {
              "$type": "BlockGridLayoutItem",
              "columnSpan": 6,
              "rowSpan": 1,
              "areas": [],
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
              "settingsKey": null
            },
            {
              "$type": "BlockGridLayoutItem",
              "columnSpan": 6,
              "rowSpan": 1,
              "areas": [],
              "contentUdi": null,
              "settingsUdi": null,
              "contentKey": "e12173d3-5030-4bb2-a17f-23e69b6597de",
              "settingsKey": null
            }
          ]
        },
        "contentData": [
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "grid new"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          },
          {
            "contentTypeKey": "77ad41ed-1a04-46a5-8d4c-3b8689fa06fc",
            "key": "e12173d3-5030-4bb2-a17f-23e69b6597de",
            "values": [
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "quote",
                "value": "grid added"
              },
              {
                "editorAlias": "Umbraco.TextBox",
                "culture": null,
                "segment": null,
                "alias": "by",
                "value": "Anna"
              }
            ]
          }
        ],
        "settingsData": [],
        "expose": [
          {
            "contentKey": "c4f4bc58-bc2b-447f-b9fa-48f142a9d3cb",
            "culture": null,
            "segment": null
          },
          {
            "contentKey": "e12173d3-5030-4bb2-a17f-23e69b6597de",
            "culture": null,
            "segment": null
          }
        ]
      }
    },
    {
      "editorAlias": "Umbraco.Tags",
      "culture": null,
      "segment": null,
      "alias": "tags",
      "value": [
        "summer",
        "beach",
        "sale"
      ]
    },
    {
      "editorAlias": "Umbraco.TrueFalse",
      "culture": null,
      "segment": null,
      "alias": "toggle",
      "value": true
    },
    {
      "editorAlias": "Umbraco.DateTime",
      "culture": null,
      "segment": null,
      "alias": "date",
      "value": "2026-12-29 12:00:00"
    },
    {
      "editorAlias": "Umbraco.Integer",
      "culture": null,
      "segment": null,
      "alias": "number",
      "value": 7
    },
    {
      "editorAlias": "Umbraco.MultiUrlPicker",
      "culture": null,
      "segment": null,
      "alias": "link",
      "value": [
        {
          "icon": "icon-link",
          "name": "New link",
          "published": true,
          "queryString": null,
          "target": null,
          "trashed": false,
          "type": "external",
          "unique": null,
          "url": "https://example.com/new",
          "culture": null
        }
      ]
    }
  ],
  "variants": [
    {
      "state": "PublishedPendingChanges",
      "publishDate": "2026-12-29T14:02:30.627+00:00",
      "scheduledPublishDate": null,
      "scheduledUnpublishDate": null,
      "id": "00000000-0000-0000-0000-000000000000",
      "flags": [],
      "createDate": "2026-12-29T14:02:29.083+00:00",
      "updateDate": "2026-12-29T14:02:30.627+00:00",
      "culture": "en-US",
      "segment": null,
      "name": "Compare new"
    },
    {
      "state": "Published",
      "publishDate": "2026-12-29T14:02:30.627+00:00",
      "scheduledPublishDate": null,
      "scheduledUnpublishDate": null,
      "id": "00000000-0000-0000-0000-000000000000",
      "flags": [],
      "createDate": "2026-12-29T14:02:29.083+00:00",
      "updateDate": "2026-12-29T14:02:30.627+00:00",
      "culture": "nl-NL",
      "segment": null,
      "name": "Vergelijk"
    }
  ]
};
