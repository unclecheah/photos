// A media link carries the whole relative path, independently of folder links.
export function readRoute(url, { directFolderLinks, directMediaLinks }) {
	const params = new URLSearchParams(url.search);
	const path = directMediaLinks && params.get('media');
	if (path) {
		const separator = path.lastIndexOf('/');
		return { folder: separator < 0 ? '' : path.slice(0, separator), media: path.slice(separator + 1) };
	}
	return { folder: directFolderLinks ? params.get('folder') || '' : '' };
}

export function routeUrl(url, { directFolderLinks, directMediaLinks }, folder, media) {
	const params = new URLSearchParams(url.search);
	params.delete('folder');
	params.delete('media');
	if (directMediaLinks && media) params.set('media', folder ? folder + '/' + media : media);
	else if (directFolderLinks && folder) params.set('folder', folder);
	return url.pathname + (params.size ? '?' + params : '');
}
