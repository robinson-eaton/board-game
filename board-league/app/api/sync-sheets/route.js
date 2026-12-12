{ status: 500 }
        );
      }
    }

    return NextResponse.json({ synced: parsedGames.length });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected sync error' },
      { status: 500 }
    );
  }
}
