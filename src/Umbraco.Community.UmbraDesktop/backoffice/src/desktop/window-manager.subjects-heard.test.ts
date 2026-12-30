import { expect } from '@open-wc/testing';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { UmbraDesktopWindowManagerContext } from './window-manager.context';

/**
 * Hearing that a window shows something else, or the same page in a frame that was loaded again
 * (#246). A subject is deliberately not on the window model, so the window list says nothing about it.
 */

it('tells a listener which window has other subjects, with the new ones already readable', () => {
  const host = new UmbElementControllerHost(document.createElement('div'));
  const manager = new UmbraDesktopWindowManagerContext(host);
  const heard: Array<[string, number]> = [];
  const stop = manager.onSubjectsChanged((id) => heard.push([id, manager.subjectsOf(id).length]));
  manager.setSubjects('w', [{ entityType: 'document', unique: 'a' } as never]);
  manager.setSubjects('w', []);
  stop();
  manager.setSubjects('w', []);
  expect(heard).to.deep.equal([['w', 1], ['w', 0]]);
  host.destroy();
});
