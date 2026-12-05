<?php

use Illuminate\Support\Facades\Schedule;

// doc 08 §A9 — run by `php artisan schedule:run` every minute (cron).
Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('queue:prune-failed')->weekly();
