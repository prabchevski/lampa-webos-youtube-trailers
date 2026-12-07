/* Lampa: open the selected YouTube trailer in the YouTube app on LG webOS. */
(function () {
    'use strict';

    var lampa = window.Lampa;
    if (!lampa || !lampa.Platform || !lampa.Platform.is('webos') || !lampa.Player) return;

    var player = lampa.Player;
    var installed = '__lampaYoutubeTrailersLgInstalled';
    if (!player.listener || typeof player.listener.follow !== 'function' || window[installed]) return;
    window[installed] = true;

    var latestPlayback = 0;
    var fallbackItem = null;

    function trailerId(item) {
        if (!item || item.youtube !== true || item.template !== 'selectbox_icon' ||
            typeof item.url !== 'string' || typeof item.id !== 'string' ||
            !/^[A-Za-z0-9_-]{11}$/.test(item.id)) return null;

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
