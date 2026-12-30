// Development review only. Keep the live album links and use real thumbnail URLs.
export function scenario(listing, mode) {
	const { media, albums } = listing;
	if (mode === '300' && media.length) {
		listing.media = Array.from({ length: 300 }, (_, index) => {
			const item = media[index % media.length];
			return { ...item, name: (index + 1) + ' ' + item.name, thumbnail: item.thumbnail + '&copy=' + index };
		});
	} else if (mode === 'photos' || mode === 'videos') {
		listing.media = media.filter(item => item.type + 's' === mode);
	} else if (mode === 'slow') {
		for (const [i, item] of [...albums, ...media].entries()) {
			item.previewSource = async () => {
				await new Promise(resolve => setTimeout(resolve, 500 + i * 373 % 1400));
				return item.thumbnail;
			};
		}
	} else if (mode === 'retry' && media[1]) {
		const item = media[1];
		item.previewSource = () => {
			delete item.previewSource;
			return 'data:image/webp;base64,AA==';
		};
	}
}
