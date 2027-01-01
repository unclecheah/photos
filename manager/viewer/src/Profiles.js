import $ from 'jquery';
import { escape } from './Report.js';
import { destination, rootWarning } from './Transfers.js';

const field = (key, label, value, attributes = '') => `<label>${label}
	<input class="form-control" name="${key}" value="${escape(value ?? '').replaceAll('"', '&quot;')}" ${attributes}></label>`;

export class Profiles {
	constructor(data, target) {
		this.data = data;
		this.target = target;
	}

	render() {
		const { active, profiles } = this.data;
		return `<section class="panel processing">
			<div class="heading"><h2>Active destination</h2><button class="btn btn-outline-secondary" data-transfer="check">Check connection</button></div>
			${destination(this.target)}
			<a href="#deploy">Deploy Website →</a> &nbsp; <a href="#scan">Scan &amp; Sync →</a>
		</section>
		<form class="panel profile-editor" method="post" autocomplete="off">
			<h2>Deployment profiles</h2>
			<p>Choose a profile to edit. Save it to switch both website deployment and media sync.</p>
			<label>Profile<select class="form-select" name="key">
				${profiles.map(p => `<option value="${escape(p.key).replaceAll('"', '&quot;')}" ${p.key === active ? 'selected' : ''}>${escape(p.name)}${p.key === active ? ' · active' : ''}</option>`).join('')}
				<option value="new">＋ New profile</option>
			</select></label>
			<div id="profile-fields">${this.fields(active)}</div>
		</form>`;
	}

	fields(key) {
		const p = this.data.profiles.find(p => p.key === key) ?? { editable: true, protocol: 'ftps', port: 21, home: '/' };
		if (!p.editable) {
			const local = key === 'local';
			return `<p>${local ? 'Practice deployment in manager/storage/rehearsal/ without connecting to a server.' :
				'This profile uses the existing private connection settings. Its authentication details stay in the private file.'}</p>
				${key === this.data.active ? '' : '<button class="btn btn-primary">Use this profile</button>'}`;
		}
		return `<div class="inputs">
			${field('name', 'Profile name', p.name, 'required maxlength="48"')}
			<label>Protocol<select class="form-select" name="protocol"><option value="ftps">FTPS · explicit TLS</option>
				<option value="sftp" ${p.protocol === 'sftp' ? 'selected' : ''}>SFTP</option></select></label>
			${field('host', 'Transfer hostname', p.host, 'required')}
			${field('port', 'Port', p.port, 'type="number" min="1" max="65535" required')}
			${field('user', 'Username', p.user, 'required autocomplete="off"')}
			${field('password', p.saved ? 'New password (blank keeps saved password)' : 'Password', '', 'type="password" autocomplete="new-password" maxlength="1024"' + (p.saved ? '' : ' required'))}
		</div>
		<small>Passwords are protected locally for your Windows account. Re-enter the password when changing the server, account or folders.</small>
		${p.saved ? '<label class="toggle"><input type="checkbox" name="forget"> Forget saved password and disable publishing</label>' : ''}
		<div class="inputs">
			${field('home', 'Account home', p.home, 'required')}
			<div id="server-identity">${this.identity(p.protocol, p)}</div>
		</div>
		<hr><h2>Website folders</h2>
		<p>Enter folders relative to the account home. The first public folder must already exist. Keep private PHP outside every public web root.</p>
		<div class="inputs">${field('publicRoot', 'Public folder', p.publicRoot, 'required placeholder="gallery.example.org"')}
			${field('privateRoot', 'Private PHP folder', p.privateRoot, 'required placeholder="gallery-php"')}</div>
		<small>Media goes into data/photos/ and data/thumbnails/ under the public folder.</small>
		<div class="warning root-warning" id="folder-warning" role="status" hidden></div>
		<label class="toggle"><input type="checkbox" name="allowPublish" ${p.allowPublish ? 'checked' : ''}> Allow publishing and managed file removal</label>
		<small>Leave this off for connection checks and previews. Saving a profile does not transfer files.</small>
		<button class="btn btn-primary">Save and activate</button>`;
	}

	identity(protocol, p = {}) {
		return protocol === 'sftp' ? field('hostKey', 'Verified SHA256 host fingerprint', p.hostKey, 'required')
			: field('tlsName', 'TLS certificate name (optional)', p.tlsName, 'placeholder="Same as hostname"');
	}

	bind(save) {
		const form = $('.profile-editor');
		const warn = () => {
			const message = rootWarning(form.find('[name=publicRoot]').val());
			form.find('#folder-warning').text(message).prop('hidden', !message);
		};
		warn();
		form.on('input', '[name=publicRoot]', warn);
		form.on('change', '[name=key]', event => {
			$('#profile-fields').html(this.fields(event.target.value));
			warn();
		});
		form.on('change', '[name=protocol]', event => {
			const protocol = event.target.value;
			form.find('[name=port]').val(protocol === 'ftps' ? 21 : 22);
			$('#server-identity').html(this.identity(protocol));
		});
		form.on('change', '[name=forget]', event => {
			form.find('[name=password]').val('').prop('disabled', event.target.checked);
			form.find('[name=allowPublish]').prop('checked', false).prop('disabled', event.target.checked);
		});
		form.on('submit', event => {
			event.preventDefault();
			const values = Object.fromEntries(new FormData(event.currentTarget));
			values.revision = this.data.revision;
			values.port = Number(values.port);
			values.allowPublish = !!values.allowPublish;
			values.forget = !!values.forget;
			if (values.allowPublish && !window.confirm('Enable publishing and managed removal on ' + values.host + ' in ' + values.publicRoot + '/ and ' + values.privateRoot + '/?')) return;
			form.find('[name=password]').val('');
			save(values);
		});
	}
}
