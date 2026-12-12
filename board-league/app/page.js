{/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="ma-title text-3xl font-bold uppercase tracking-wide text-zinc-950 sm:text-4xl"
            style={{ textShadow: '0 2px 0 #facc15' }}
          >
            Thursday Game Nights
          </h1>
          <p className="mt-1 text-sm font-semibold text-zinc-700">
            Weekly slate voting, table splits &amp; 7/5/3 standings
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {user ? (
            <div className="ma-pill flex items-center gap-3 rounded-xl bg-[#faf6ec] px-3.5 py-2 text-xs font-semibold text-zinc-900">
              <span className="max-w-[180px] truncate">{user.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border-2 border-black bg-white px-2.5 py-1 text-xs font-bold hover:bg-zinc-100"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="ma-pill rounded-xl bg-[#faf6ec] px-4 py-2 text-sm font-bold text-zinc-900 hover:bg-white"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      {/* Navigation Tabs & Game Night Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-2.5" aria-label="Main views">
          <button
            type="button"
            onClick={() => setActiveTab('choose')}
            className={`ma-pill rounded-xl px-4 py-2 text-sm font-extrabold uppercase tracking-wide ${
              activeTab === 'choose'
                ? 'bg-[#facc15] text-black'
                : 'bg-[#faf6ec] text-zinc-900 hover:bg-white'
            }`}
          >
            Choose Game
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scores')}
            className={`ma-pill rounded-xl px-4 py-2 text-sm font-extrabold uppercase tracking-wide ${
              activeTab === 'scores'
                ? 'bg-[#facc15] text-black'
                : 'bg-[#faf6ec] text-zinc-900 hover:bg-white'
            }`}
          >
            Scores
          </button>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="night-date-select"
            className="text-xs font-extrabold uppercase tracking-wide text-zinc-800"
          >
            Game Night:
          </label>
          <select
            id="night-date-select"
            name="nightId"
            value={selectedNightId}
            onChange={(e) => handleNightChange(e.target.value)}
            className="ma-pill rounded-xl bg-[#faf6ec] px-3 py-1.5 text-sm font-bold text-zinc-900"
          >
            {nights.map((n) => (
              <option key={n.id} value={n.id}>
                {formatNightDate(n.night_date)}
                {n.night_date === upcomingThu ? ' (Upcoming Thu)' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddDate((prev) => !prev)}
            className="ma-pill rounded-xl bg-[#faf6ec] px-3 py-1.5 text-xs font-extrabold text-zinc-900 hover:bg-white"
          >
            {showAddDate ? 'Cancel' : '+ Date'}
          </button>
        </div>
      </div>
