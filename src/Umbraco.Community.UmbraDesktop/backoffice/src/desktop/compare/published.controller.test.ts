import { expect } from '@open-wc/testing';
import { UmbraDesktopPublishedController } from './published.controller';
import { UmbContextProvider } from '@umbraco-cms/backoffice/context-api';
import { UmbElementControllerHost } from '@umbraco-cms/backoffice/controller-api';
import { Subject } from '@umbraco-cms/backoffice/external/rxjs';
import { UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT } from '@umbraco-cms/backoffice/management-api';

it('hears a publish and an unpublish of any document, and nothing else', async () => {
  const wrapper = document.createElement('div');
  const inner = document.createElement('div');
  wrapper.append(inner);
  document.body.append(wrapper);
  const events = new Subject<unknown>();
  const provider = new UmbContextProvider(wrapper, UMB_MANAGEMENT_API_SERVER_EVENT_CONTEXT, { events, getHostElement: () => wrapper } as never);
  provider.hostConnected();
  const host = new UmbElementControllerHost(inner);
  host.hostConnected();
  const heard: string[] = [];
  new UmbraDesktopPublishedController(host, (key) => heard.push(key));
  await new Promise((resolve) => setTimeout(resolve, 20));
  const send = (eventType: string, key: string, eventSource = 'Umbraco:CMS:Document') => events.next({ eventType, eventSource, key });
  send('Published', 'a');
  // What Umbraco sends for a save, also for the save half of Save and publish.
  send('Updated', 'b');
  send('Unpublished', 'c');
  send('Published', 'd', 'Umbraco:CMS:Media');
  expect(heard).to.deep.equal(['a', 'c']);
  host.destroy();
  provider.hostDisconnected();
  wrapper.remove();
});
