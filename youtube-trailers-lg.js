/* Lampa: show original-language trailers and open them in YouTube on LG webOS. */
(function () {
    'use strict';

    var lampa = window.Lampa;
    if (!lampa || !lampa.Platform || !lampa.Player) return;

    var player = lampa.Player;
    var isWebos = lampa.Platform.is('webos');
    var installed = '__lampaYoutubeTrailersLgInstalled';
    if (!player.listener || typeof player.listener.follow !== 'function' || window[installed]) return;
    window[installed] = true;

    var latestPlayback = 0;
    var fallbackItem = null;
    var videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
    var youtubeWatchUrl = 'https://www.youtube.com/watch?v=';

    function youtubeVideos(response, languages) {
        if (!response || !Array.isArray(response.results)) return [];
        return response.results.filter(function (video) {
            return video && video.youtube !== false && (!video.site || video.site === 'YouTube') &&
                typeof video.key === 'string' && videoIdPattern.test(video.key) &&
                languages.indexOf(video.iso_639_1) !== -1;
        });
    }

    function addTrailerMenu(start, videos, language) {
        if (!start || !start.html) return;
        var $ = window.jQuery;
        var sources = start.html.find('.buttons--container').first();
        if (!sources.length || sources.find('.view--original-youtube-trailer').length) return;

        var title = lampa.Lang.translate('title_trailers');
        var languageKey = 'filter_lang_' + language;
        var languageName = lampa.Lang.translate(languageKey);
        var items = videos.map(function (video) {
            return {
                title: $('<span>').text(video.name || title).html(),
                id: video.key,
                youtube: true,
                template: 'selectbox_icon',
                url: youtubeWatchUrl + video.key,
                thumbnail: 'https://i.ytimg.com/vi/' + video.key + '/default.jpg'
            };
        });

        var button = $('<div class="full-start__button selector view--original-youtube-trailer">' +
            '<svg><use xlink:href="#sprite-trailer"></use></svg><span></span></div>');
        button.find('span').text(title);
        button.data('subtitle', languageName === languageKey ? language.toUpperCase() : languageName);
        button.on('hover:enter', function () {
            lampa.Select.show({
                title: 'YouTube - ' + title,
                items: items,
                onSelect: function (item) {
                    start.toggle();
                    if (isWebos) {
                        player.play(item);
                        player.playlist(items);
                    } else {
                        window.open(item.url, '_blank', 'noopener');
                    }
                },
                onBack: function () { start.toggle(); }
            });
        });
        sources.append(button);
        start.emit('groupButtons');
    }

    if (lampa.Listener && window.jQuery && (isWebos || lampa.Platform.is('browser'))) {
        lampa.Listener.follow('full', function (event) {
            if (event.type !== 'build' || event.name !== 'start') return;
            var movie = event.data && event.data.movie;
            var settings = window.lampa_settings;
            if (!movie || movie.adult || settings && (settings.read_only ||
                settings.disable_features && settings.disable_features.trailers)) return;

            var language = movie.original_language;
            if (!/^[a-z]{2}$/.test(language) || language === 'ru' || language === 'en' ||
                !/^\d+$/.test(movie.id) || ['tmdb', 'cub'].indexOf(movie.source) === -1) return;

            var selected = lampa.Storage.field('tmdb_lang');
            if (youtubeVideos(event.data.videos, ['ru', 'en', selected]).length) return;

            var tmdb = lampa.Api && lampa.Api.sources && lampa.Api.sources.tmdb;
            if (!tmdb || typeof tmdb.get !== 'function') return;
            var media = movie.original_name || movie.first_air_date ? 'tv' : 'movie';
            var path = media + '/' + movie.id + '/videos';
            var cache = { life: 60 * 24 * 7 };

            function loadOriginalLanguage() {
                tmdb.get(path, { langs: language }, function (response) {
                    var trailers = youtubeVideos(response, [language]).filter(function (video) {
                        return video.type === 'Trailer';
                    });
                    if (trailers.length) addTrailerMenu(event.item, trailers, language);
                }, null, cache);
            }

            if (selected === 'ru') loadOriginalLanguage();
            else tmdb.get(path, { langs: 'ru' }, function (response) {
                var russian = youtubeVideos(response, ['ru']);
                if (russian.length) addTrailerMenu(event.item, russian, 'ru');
                else loadOriginalLanguage();
            }, null, cache);
        });
    }

    if (!isWebos) return;

    function trailerId(item) {
        if (!item || item.youtube !== true || item.template !== 'selectbox_icon' ||
            typeof item.url !== 'string' || typeof item.id !== 'string' ||
            !videoIdPattern.test(item.id)) return null;

        var link = /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#]|$)/i.exec(item.url);
        return link && link[1] === item.id ? item.id : null;
    }

    player.listener.follow('create', function (event) {
        var item = event.data;
        if (item === fallbackItem) return;

        var playback = ++latestPlayback;
        var id = trailerId(item);
        if (!id || typeof event.abort !== 'function') return;

        var service = window.webOS && window.webOS.service;
        if (!service || typeof service.request !== 'function') {
            lampa.Noty.show('Lampa не может открыть приложение YouTube на этом устройстве');
            return;
        }

        function playInLampa(error) {
            window.setTimeout(function () {
                if (playback !== latestPlayback) return;
                latestPlayback++;

                var code = error && error.errorCode;
                var message = 'Не удалось открыть YouTube. Запускаем трейлер в Lampa';
                lampa.Noty.show(typeof code === 'number' ? message + ' (' + code + ')' : message);

                fallbackItem = item;
                try {
                    player.play(item);
                } finally {
                    fallbackItem = null;
                }
            }, 0);
        }

        event.abort();
        try {
            service.request('luna://com.webos.applicationManager', {
                method: 'launch',
                parameters: {
                    id: 'youtube.leanback.v4',
                    params: { contentTarget: 'v=' + id }
                },
                onFailure: playInLampa
            });
        } catch (error) {
            playInLampa(error);
        }
    });
}());
