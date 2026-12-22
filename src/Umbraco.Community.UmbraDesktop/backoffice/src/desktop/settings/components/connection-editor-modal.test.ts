import { expect } from '@open-wc/testing';
import en from '../../localization/en.js';
import type { UmbraDesktopConnectionEditorModalData } from '../modal-tokens.js';
import './connection-editor-modal.element.js';
import type { UmbraDesktopConnectionEditorModalElement } from './connection-editor-modal.element.js';
import { umbLocalizationManager } from '@umbraco-cms/backoffice/localization-api';

umbLocalizationManager.registerLocalization({
  $code: 'en',
  $dir: 'ltr',
  ...Object.fromEntries(Object.entries(en.umbraDesktop).map(([key, value]) => [`umbraDesktop_${key}`, value])),
} as never);

/** A connection with its credentials stored, as the editor is given it. */
const STORED = {
  name: 'Client A',
  baseUrl: 'https://client-a.example.com',
  colour: '#3544b1',
  clientId: 'umbraco-back-office-desktop',
  hasClientSecret: true,
};

/**
 * The editor asks for the secret again when a connection's credentials would go somewhere new. The
 * server refuses it anyway; this is about saying so while the person can still see the field.
 */
describe('the connection editor and a stored secret', () => {
  let editor: UmbraDesktopConnectionEditorModalElement;

  afterEach(() => editor.remove());

  /**
   * Mount the editor by hand, since `fixture()` waits on core elements a bare test page lacks.
   * @param connection The connection to edit.
   */
  const edit = async (connection: UmbraDesktopConnectionEditorModalData['connection']) => {
    editor = document.createElement('umbradesktop-connection-editor-modal') as UmbraDesktopConnectionEditorModalElement;
    editor.lang = 'en';
    editor.data = { connection };
    document.body.append(editor);
    await editor.updateComplete;
  };

  /**
   * Type into the field with this label.
   * @param label The field's label.
   * @param value What to type.
   */
  const type = async (label: string, value: string) => {
    const input = [...editor.shadowRoot!.querySelectorAll('uui-input')].find((field) => field.getAttribute('label') === label)!;
    (input as unknown as { value: string }).value = value;
    input.dispatchEvent(new Event('input'));
    await editor.updateComplete;
  };

  /**
   * Whether Save can be pressed.
   * @returns True when it can.
   */
  const canSave = () =>
    ([...editor.shadowRoot!.querySelectorAll('uui-button')].find((button) => button.getAttribute('label') === 'Save') as unknown as {
      disabled: boolean;
    }).disabled === false;

  /**
   * Everything the editor says.
   * @returns Its text.
   */
  const text = () => editor.shadowRoot!.textContent ?? '';

  const NEEDED = en.umbraDesktop.connectionSecretNeededAgain;

  for (const [label, value] of [
    ['Address', 'https://elsewhere.example.com'],
    ['Client ID', 'umbraco-back-office-other'],
  ]) {
    it(`asks for the secret again when ${label} changes, and waits for it`, async () => {
      await edit(STORED);
      expect(canSave(), 'before a change').to.equal(true);

      await type(label, value);
      expect(canSave(), 'without the secret').to.equal(false);
      expect(text()).to.contain(NEEDED);
      expect(text(), 'no advice to leave it blank').not.to.contain(en.umbraDesktop.connectionSecretStored);

      await type('Client secret', 'new-secret');
      expect(canSave(), 'with the secret').to.equal(true);
    });
  }

  it('stops asking when the address goes back to what it was', async () => {
    await edit(STORED);
    await type('Address', 'https://elsewhere.example.com');
    await type('Address', `${STORED.baseUrl}/`);

    expect(canSave()).to.equal(true);
    expect(text()).not.to.contain(NEEDED);
  });

  it('does not ask when only the name changes', async () => {
    await edit(STORED);
    await type('Name', 'Renamed');

    expect(canSave()).to.equal(true);
    expect(text()).to.contain(en.umbraDesktop.connectionSecretStored);
  });

  it('does not ask when no secret is stored, because there is nothing to protect', async () => {
    await edit({ ...STORED, hasClientSecret: false });
    await type('Address', 'https://elsewhere.example.com');

    expect(canSave()).to.equal(true);
    expect(text()).not.to.contain(NEEDED);
  });

  it('leaves a half-typed address to the message about the address', async () => {
    await edit(STORED);
    await type('Address', 'https://');

    expect(canSave()).to.equal(false);
    expect(text()).to.contain(en.umbraDesktop.connectionUrlInvalid);
    expect(text()).not.to.contain(NEEDED);
  });
});
